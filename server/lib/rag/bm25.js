import { tokens } from './textNormalize.js';

/** Pure Okapi BM25. Count document frequencies once, not once per document. */
export function bm25(query, documents, k = 50) {
  const queryTerms = [...new Set(tokens(query))];
  const frequencies = new Map(queryTerms.map(term => [term, 0]));
  const docs = documents.map(doc => {
    const words = tokens(doc.text);
    const counts = new Map();
    for (const word of words) counts.set(word, (counts.get(word) || 0) + 1);
    for (const term of queryTerms) if (counts.has(term)) frequencies.set(term, frequencies.get(term) + 1);
    return { doc, length: words.length, counts };
  });
  const average = docs.reduce((sum, doc) => sum + doc.length, 0) / (docs.length || 1) || 1;
  const idf = new Map(queryTerms.map(term => [term, Math.log(1 + (docs.length - frequencies.get(term) + 0.5) / (frequencies.get(term) + 0.5))]));
  return docs.map(({doc, length, counts}) => {
    let score = 0;
    for (const term of queryTerms) {
      const tf = counts.get(term) || 0;
      score += idf.get(term) * tf * 2.2 / (tf + 1.2 * (0.25 + 0.75 * length / average));
    }
    return {id: doc.id, kind: doc.kind, score};
  }).filter(result => result.score > 0).sort((a, b) => b.score - a.score).slice(0, k);
}
