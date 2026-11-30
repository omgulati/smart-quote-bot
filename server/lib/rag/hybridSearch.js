import { sizeCompatible } from "./textNormalize.js";
export function fuse(keyword, vector, documents, query, k) {
  const map = new Map();
  for (const [type, list] of [
    ["bm25", keyword],
    ["vector", vector],
  ])
    list.forEach((x, i) => {
      const item = map.get(x.id) || {
        id: x.id,
        fusedScore: 0,
        bm25Rank: null,
        vectorScore: null,
      };
      item.fusedScore += 1 / (60 + i + 1);
      if (type === "bm25") item.bm25Rank = i + 1;
      else item.vectorScore = x.score;
      map.set(x.id, item);
    });
  return [...map.values()]
    .map((r) => ({ ...documents.find((d) => d.id === r.id), ...r }))
    .filter((x) => x.kind !== "product" || sizeCompatible(query, x.text))
    .sort((a, b) => b.fusedScore - a.fusedScore)
    .slice(0, k);
}
