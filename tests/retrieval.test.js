import { it, expect, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Store } from "../server/lib/store.js";
import { Retriever } from "../server/lib/rag/indexer.js";
import { fuse } from "../server/lib/rag/hybridSearch.js";
import { products } from "../server/lib/seed.js";
import { verify, sign } from "../server/lib/auth.js";
import { createHmac } from "node:crypto";
it("RRF combines ranks and filters incorrect sizes", () => {
  const docs = [
    { id: "a", kind: "product", text: "150ml cups" },
    { id: "b", kind: "product", text: "250ml cups" },
  ];
  const r = fuse(
    [
      { id: "b", score: 3 },
      { id: "a", score: 2 },
    ],
    [{ id: "a", score: 0.9 }],
    docs,
    "150ml cups",
    5,
  );
  expect(r.map((x) => x.id)).toEqual(["a"]);
  expect(r[0].bm25Rank).toBe(2);
  expect(r[0].vectorScore).toBe(0.9);
  expect(r[0].fusedScore).toBeCloseTo(1 / 62 + 1 / 61);
});
it("index embeds only changed text; price edits do not re-embed; deleted vectors disappear", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sqb-index-"));
  try {
    const repo = new Store(dir);
    await repo.write("products", products);
    await repo.write("kb_chunks", []);
    const embed = vi.fn(async (texts) => texts.map(() => [1, 0, 0]));
    const provider = {
      configured: () => true,
      c: { EMBEDDING_PROVIDER: "mock", EMBEDDING_MODEL: "test" },
      embed,
    };
    const index = new Retriever(repo, provider);
    await index.refresh();
    expect(embed.mock.calls[0][0]).toHaveLength(6);
    embed.mockClear();
    await repo.update("products", (v) =>
      v.map((p, i) => (i ? p : { ...p, retail_price: 61 })),
    );
    await index.refresh();
    expect(embed).not.toHaveBeenCalled();
    await repo.update("products", (v) =>
      v.map((p, i) => (i ? p : { ...p, aliases: p.aliases + ", tea vessel" })),
    );
    await index.refresh();
    expect(embed).toHaveBeenCalledTimes(1);
    expect(embed.mock.calls[0][0]).toHaveLength(1);
    await repo.update("products", (v) => v.slice(1));
    await index.refresh();
    expect(index.vector.items.has("cups-150")).toBe(false);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
it("expired, malformed and invalid-signature sessions fail verification", () => {
  const secret = "k".repeat(48),
    u = { id: "a", role: "admin", token_version: 0 };
  expect(verify(sign(u, secret), secret)?.sub).toBe("a");
  expect(verify(sign(u, secret) + "x", secret)).toBe(null);
  const p = Buffer.from(
    JSON.stringify({ sub: "a", iat: 1, exp: 2, ver: 0 }),
  ).toString("base64url");
  const s = createHmac("sha256", secret).update(p).digest("base64url");
  expect(verify(p + "." + s, secret)).toBe(null);
  expect(verify("invalid", secret)).toBe(null);
});
it("keeps the newly asked size when chat history mentions another size", () => {
  const docs = [
    { id: "a", kind: "product", text: "150ml Paper Cups | 100 pcs/pack" },
    { id: "b", kind: "product", text: "250ml Paper Cups | 100 pcs/pack" },
    { id: "c", kind: "product", text: "Aluminum Foil Containers 450ml | 50 pcs/pack" },
  ];
  const ranks = [{ id: "a", score: 2 }, { id: "b", score: 2 }, { id: "c", score: 1 }];
  // Search query = current message + earlier user messages (as chat.js builds it).
  const query = "250ml cups 10 packs Price for 15 packs of 150ml paper cups?";
  const ids = fuse(ranks, [], docs, query, 5).map((x) => x.id);
  expect(ids).toContain("b");
  expect(ids).toContain("a");
  expect(ids).not.toContain("c");
});
