// Same interface as Store (store.js), backed by a private Vercel Blob store.
// Used on Vercel, where function instances have no permanent disk. Each
// collection is one private JSON file: data/<name>.json. Credentials come from
// BLOB_READ_WRITE_TOKEN (set by Vercel when the store is connected).
import { get, put, list, del } from "@vercel/blob";

const PRIVATE = { access: "private" };
const WRITE = { ...PRIVATE, addRandomSuffix: false, allowOverwrite: true, contentType: "application/json" };
const CACHE_MS = 5000; // short per-instance read cache; keeps Blob operations low

export class BlobStore {
  constructor(prefix = "data/") {
    this.prefix = prefix;
    this.queues = new Map();
    this.cache = new Map();
  }
  key(name) {
    if (!/^[a-z_]+$/.test(name)) throw Error("Invalid collection");
    return this.prefix + name + ".json";
  }
  async fetchText(pathname) {
    const r = await get(pathname, { ...PRIVATE, useCache: false });
    if (!r || r.statusCode !== 200) return null;
    return await new Response(r.stream).text();
  }
  async load(name, seed) {
    const text = await this.fetchText(this.key(name));
    if (text === null) {
      await this.write(name, seed);
      return structuredClone(seed);
    }
    try {
      return JSON.parse(text);
    } catch {
      await put(`${this.prefix}${name}.corrupt-${Date.now()}.json`, text, WRITE);
      await this.write(name, seed);
      return structuredClone(seed);
    }
  }
  async read(name, seed = []) {
    const hit = this.cache.get(name);
    if (hit && Date.now() - hit.at < CACHE_MS) return structuredClone(hit.value);
    const value = await this.load(name, seed);
    this.cache.set(name, { at: Date.now(), value: structuredClone(value) });
    return value;
  }
  async write(name, value) {
    await put(this.key(name), JSON.stringify(value), WRITE);
    this.cache.set(name, { at: Date.now(), value: structuredClone(value) });
  }
  async update(name, fn, seed = []) {
    // Serialised per instance; always reads fresh so edits are not lost to the cache.
    const next = (this.queues.get(name) || Promise.resolve())
      .catch(() => {})
      .then(async () => {
        const v = await this.load(name, seed);
        const result = await fn(v);
        await this.write(name, result);
        return result;
      });
    this.queues.set(name, next);
    return next;
  }
  async backupNames() {
    const { blobs } = await list({ prefix: this.prefix + "backups/", limit: 1000 });
    return blobs
      .map((b) => b.pathname.slice((this.prefix + "backups/").length))
      .filter((n) => /^products-\d+\.json$/.test(n))
      .sort();
  }
  async backup(products) {
    const name = `products-${Date.now()}.json`;
    await put(this.prefix + "backups/" + name, JSON.stringify(products), { ...WRITE, allowOverwrite: false });
    const names = await this.backupNames();
    const old = names.slice(0, -10).map((n) => this.prefix + "backups/" + n);
    if (old.length) await del(old);
  }
  async backups() {
    return (await this.backupNames()).reverse();
  }
  async restoreData(name) {
    if (!/^products-\d+\.json$/.test(name)) throw Error("Invalid backup name");
    const text = await this.fetchText(this.prefix + "backups/" + name);
    if (text === null) throw Error("Backup not found");
    return JSON.parse(text);
  }
}
