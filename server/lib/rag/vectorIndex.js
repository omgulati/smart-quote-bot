export function unit(v) {
  const n = Math.hypot(...v);
  if (!n || v.some((x) => !Number.isFinite(x))) throw Error("Invalid vector");
  return Float32Array.from(v, (x) => x / n);
}
export class VectorIndex {
  items = new Map();
  upsert(id, kind, vector, hash) {
    this.items.set(id, { id, kind, vector: unit(vector), hash });
  }
  remove(id) {
    this.items.delete(id);
  }
  search(query, k = 50, kind) {
    const q = unit(query);
    return [...this.items.values()]
      .filter((i) => (!kind || i.kind === kind) && i.vector.length === q.length)
      .map((i) => ({
        id: i.id,
        kind: i.kind,
        score: i.vector.reduce((s, v, j) => s + v * q[j], 0),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, k);
  }
}
