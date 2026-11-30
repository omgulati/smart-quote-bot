import { it, expect, vi } from "vitest";
// In-memory stand-in for the private Vercel Blob store.
const files = new Map();
vi.mock("@vercel/blob", () => ({
  get: async (p) => (files.has(p) ? { statusCode: 200, stream: new Response(files.get(p)).body } : null),
  put: async (p, body, o) => {
    if (o.allowOverwrite === false && files.has(p)) throw Error("exists");
    files.set(p, String(body));
    return { pathname: p };
  },
  list: async ({ prefix }) => ({ blobs: [...files.keys()].filter((k) => k.startsWith(prefix)).map((pathname) => ({ pathname, url: pathname })) }),
  del: async (paths) => [].concat(paths).forEach((p) => files.delete(p)),
}));
const { BlobStore } = await import("../server/lib/blobStore.js");

it("blob store seeds, updates without losing concurrent writes, and recovers corrupt data", async () => {
  const s = new BlobStore("t/");
  expect(await s.read("products", [{ id: 1 }])).toEqual([{ id: 1 }]);
  await Promise.all([1, 2, 3].map((n) => s.update("logs", (v) => [...v, n])));
  expect((await s.update("logs", (v) => v)).sort()).toEqual([1, 2, 3]);
  files.set("t/settings.json", "{not json");
  expect(await s.read("settings", { ok: true })).toEqual({ ok: true });
  expect([...files.keys()].some((k) => k.startsWith("t/settings.corrupt-"))).toBe(true);
});

it("blob store keeps only the 10 newest backups and restores by name", async () => {
  const s = new BlobStore("b/");
  for (let i = 0; i < 12; i++) {
    files.set(`b/backups/products-${1000 + i}.json`, JSON.stringify([i]));
  }
  await s.backup([99]);
  const names = await s.backups();
  expect(names).toHaveLength(10);
  expect(await s.restoreData(names[0])).toEqual([99]);
  await expect(s.restoreData("../evil.json")).rejects.toThrow("Invalid backup name");
});
