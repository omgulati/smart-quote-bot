import { bm25 } from "./bm25.js";
import { fuse } from "./hybridSearch.js";
import { VectorIndex } from "./vectorIndex.js";
import { productText, normalize } from "./textNormalize.js";
import { hash, mask } from "../security.js";
export class Retriever {
  constructor(repo, providers) {
    this.repo = repo;
    this.providers = providers;
    this.vector = new VectorIndex();
    this.docs = [];
    this.tail = Promise.resolve();
    this.error = null;
    this.pending = 0;
  }
  async refresh(force = false) {
    const products = await this.repo.read("products"),
      chunks = await this.repo.read("kb_chunks");
    this.docs = [
      ...products.map((p) => ({
        id: p.id,
        kind: "product",
        text: productText(p),
        product: p,
      })),
      ...chunks.map((c) => ({ ...c, kind: "chunk" })),
    ];
    for (const id of this.vector.items.keys())
      if (!this.docs.some((d) => d.id === id)) this.vector.remove(id);
    this.tail = this.tail
      .catch(() => {})
      .then(() => this.index(force))
      .catch((e) => {
        this.error =
          "Embedding service unavailable; keyword search remains active.";
        this.pending = 0;
      });
    return this.tail;
  }
  async index(force) {
    if (!this.providers.configured("EMBEDDING")) return;
    const c = this.providers.c;
    let saved = await this.repo.read("vectors", { meta: {}, items: [] });
    if (
      force ||
      saved.meta.provider !== c.EMBEDDING_PROVIDER ||
      saved.meta.model !== c.EMBEDDING_MODEL
    ) {
      saved = { meta: {}, items: [] };
      this.vector = new VectorIndex();
    }
    for (const v of saved.items) {
      const d = this.docs.find((d) => d.id === v.id);
      if (d && hash(d.text) === v.content_hash)
        this.vector.upsert(v.id, v.kind, v.vector, v.content_hash);
    }
    const pending = this.docs.filter(
      (d) => this.vector.items.get(d.id)?.hash !== hash(d.text),
    );
    this.pending = pending.length;
    for (let i = 0; i < pending.length; i += 32) {
      const batch = pending.slice(i, i + 32);
      const vectors = await this.providers.embed(
        batch.map((d) => mask(d.text)),
      );
      for (let j = 0; j < batch.length; j++) {
        const d = batch[j];
        if (this.docs.some((x) => x.id === d.id && x.text === d.text))
          this.vector.upsert(d.id, d.kind, vectors[j], hash(d.text));
        this.pending--;
      }
    }
    this.error = null;
    await this.repo.update(
      "vectors",
      () => ({
        meta: {
          provider: c.EMBEDDING_PROVIDER,
          model: c.EMBEDDING_MODEL,
          dim: [...this.vector.items.values()][0]?.vector.length || 0,
          updated_at: new Date().toISOString(),
        },
        items: [...this.vector.items.values()].map((v) => ({
          id: v.id,
          kind: v.kind,
          vector: [...v.vector],
          content_hash: v.hash,
        })),
      }),
      { meta: {}, items: [] },
    );
  }
  status() {
    return {
      mode:
        this.providers.configured("EMBEDDING") && !this.error
          ? "hybrid"
          : "keyword-only",
      total: this.docs.length,
      embedded: this.vector.items.size,
      pending: this.pending,
      last_error: this.error,
      provider: this.providers.c.EMBEDDING_PROVIDER || null,
      model: this.providers.c.EMBEDDING_MODEL || null,
    };
  }
  async search(query) {
    let vec = null;
    try {
      if (this.providers.configured("EMBEDDING"))
        [vec] = await this.providers.embed([mask(query)]);
    } catch {}
    const results = {};
    for (const kind of ["product", "chunk"]) {
      const docs = this.docs.filter((d) => d.kind === kind);
      const keyword = bm25(
        query,
        docs.map((d) => ({
          ...d,
          text: (d.heading ? d.heading + " " : "") + d.text,
        })),
      );
      const vectors = vec ? this.vector.search(vec, 50, kind) : [];
      results[kind === "product" ? "products" : "chunks"] = fuse(
        keyword,
        vectors,
        docs,
        query,
        kind === "product" ? 30 : 5,
      );
    }
    return { ...results, mode: vec ? "hybrid" : "keyword-only" };
  }
}
