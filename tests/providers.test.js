import { it, expect, vi } from "vitest";
import { Providers } from "../server/lib/providers.js";
import { Store } from "../server/lib/store.js";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { mask, redact } from "../server/lib/security.js";
const intent = {
  intent: "greeting",
  language: "en",
  message: "",
  policy_query: null,
  items: [],
};
for (const provider of ["openai-compatible", "gemini", "anthropic"])
  it(
    provider + " intent adapter uses headers and price-blind context",
    async () => {
      const fetch = vi.fn(async () => ({
        ok: true,
        json: async () =>
          provider === "openai-compatible"
            ? { choices: [{ message: { content: JSON.stringify(intent) } }] }
            : provider === "gemini"
              ? {
                  candidates: [
                    { content: { parts: [{ text: JSON.stringify(intent) }] } },
                  ],
                }
              : { content: [{ type: "tool_use", input: intent }] },
      }));
      const p = new Providers(
        {
          LLM_PROVIDER: provider,
          LLM_MODEL: "chosen-model",
          LLM_API_KEY: "secret-api-key",
          LLM_BASE_URL: "https://example.test/v1",
          LLM_DAILY_LIMIT: 100,
          LLM_TIMEOUT_MS: 2000,
        },
        fetch,
      );
      expect(
        await p.extractIntent(
          [
            {
              id: "a",
              item_name: "cup",
              retail_price: 999,
              aliases: "chai",
              pack_size: "100 pcs",
              stock_status: "In Stock",
            },
          ],
          "hi",
          [],
        ),
      ).toEqual(intent);
      const [url, opts] = fetch.mock.calls[0];
      expect(url).not.toContain("secret-api-key");
      expect(opts.body).not.toContain("999");
      expect(JSON.stringify(opts.headers)).toContain("secret-api-key");
    },
  );
for (const provider of ["openai-compatible", "gemini"])
  it(provider + " embeddings validate batches", async () => {
    const fetch = vi.fn(async () => ({
      ok: true,
      json: async () =>
        provider === "gemini"
          ? { embeddings: [{ values: [1, 0] }] }
          : { data: [{ index: 0, embedding: [1, 0] }] },
    }));
    const p = new Providers(
      {
        EMBEDDING_PROVIDER: provider,
        EMBEDDING_MODEL: "chosen-model",
        EMBEDDING_API_KEY: "secret",
        EMBEDDING_BASE_URL: "https://example.test/v1",
        EMBEDDING_DAILY_LIMIT: 100,
      },
      fetch,
    );
    expect(await p.embed(["chai cup"])).toEqual([[1, 0]]);
    expect(fetch.mock.calls[0][0]).not.toContain("secret");
  });
it("provider retries transient errors and enforces daily caps", async () => {
  const f = vi
    .fn()
    .mockResolvedValueOnce({ ok: false, status: 503 })
    .mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: JSON.stringify(intent) } }],
      }),
    });
  const p = new Providers(
    {
      LLM_PROVIDER: "openai-compatible",
      LLM_MODEL: "m",
      LLM_API_KEY: "k",
      LLM_BASE_URL: "https://example.test",
      LLM_DAILY_LIMIT: 2,
      LLM_TIMEOUT_MS: 1000,
    },
    f,
  );
  expect((await p.extractIntent([], "hi", [])).intent).toBe("greeting");
  await expect(p.extractIntent([], "hi", [])).rejects.toThrow("Daily");
});
it("atomic write queue does not lose concurrent updates; corrupt data is quarantined", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "sqb-store-"));
  try {
    const s = new Store(dir);
    await s.read("logs", []);
    await Promise.all(
      Array.from({ length: 20 }, (_, i) => s.update("logs", (v) => [...v, i])),
    );
    expect((await s.read("logs")).length).toBe(20);
    await fs.writeFile(path.join(dir, "logs.json"), "{broken");
    expect(await s.read("logs", [1])).toEqual([1]);
    expect((await fs.readdir(dir)).some((f) => f.includes(".corrupt-"))).toBe(
      true,
    );
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
it("privacy masks email and phone, redacts known secrets", () => {
  expect(mask("Call 9876543210 or me@example.com")).toBe(
    "Call 98******10 or m***@example.com",
  );
  expect(
    redact("Bearer abc sqb_live_123 key=123 mykey", ["mykey"]),
  ).not.toContain("mykey");
});
it("falls back to the next model when the first is overloaded", async () => {
  const f = vi.fn(async (url) =>
    String(url).includes("busy-model")
      ? { ok: false, status: 503 }
      : { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(intent) }] } }] }) },
  );
  const p = new Providers(
    { LLM_PROVIDER: "gemini", LLM_MODEL: "busy-model", LLM_FALLBACK_MODELS: "good-model", LLM_API_KEY: "k", LLM_DAILY_LIMIT: 10, LLM_TIMEOUT_MS: 1000 },
    f,
  );
  expect((await p.extractIntent([], "hi", [])).intent).toBe("greeting");
  expect(f.mock.calls.at(-1)[0]).toContain("good-model");
});
