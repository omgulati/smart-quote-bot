import { Store } from "../store.js";
import { BlobStore } from "../blobStore.js";
// "file": JSON files in DATA_DIR (local, Docker, Render disk).
// "blob": private Vercel Blob store (Vercel, where there is no permanent disk).
export function createRepository(config) {
  const cfg = typeof config === "string" ? { DATA_DIR: config } : config;
  return cfg.STORAGE === "blob" ? new BlobStore() : new Store(cfg.DATA_DIR);
}
