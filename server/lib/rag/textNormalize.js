const numbers = {
  ek: 1,
  do: 2,
  teen: 3,
  char: 4,
  paanch: 5,
  panch: 5,
  das: 10,
  bees: 20,
  pachaas: 50,
  sau: 100,
  hazaar: 1000,
  एक: 1,
  दो: 2,
  तीन: 3,
  पांच: 5,
  दस: 10,
  बीस: 20,
  सौ: 100,
  हजार: 1000,
};
export function normalize(s) {
  return s
    .toLowerCase()
    .normalize("NFKC")
    .replace(/\bdo you\b/g, "you")
    .replace(/\b(deliver|delivers|delivery)\b/g, "delivery")
    .replace(/\b(print|printed|printing)\b/g, "printing")
    .replace(/\breturns\b/g, "return")
    .replace(/(\d+)\s*[- ]?\s*(ml|inch|ply)\b/g, "$1$2")
    .replace(/(\d+)\s*"/g, "$1inch")
    .replace(/[\p{L}\p{N}]+/gu, (w) =>
      numbers[w] === undefined ? w : String(numbers[w]),
    )
    .replace(/\b(pieces?|nos|pcs)\b/g, "pcs")
    .replace(/\b(packets?|pkts?|packs?|bundles?)\b/g, "pack")
    .replace(/\b(cups|bags|boxes|rolls|containers)\b/g, (w) =>
      w === "boxes" ? "box" : w.slice(0, -1),
    )
    .replace(/(?<!\d)\.|\.(?!\d)/g, " ")
    .replace(/[^\p{L}\p{N}.]+/gu, " ")
    .trim();
}
const stop = new Set(
  "ka ki ke hai kya batao chahiye aur the a an of for do you is are me price rate quote please what sell need want to we our in on with by from that this it can could would will about have aap bataiye".split(
    " ",
  ),
);
export const tokens = (s) =>
  normalize(s)
    .split(/\s+/)
    .filter((t) => t && !stop.has(t));
export const sizeTokens = (s) =>
  normalize(s).match(/\b\d+(?:ml|inch|ply)\b/g) || [];
export const productText = (p) =>
  `${p.item_name} | ${p.pack_size} | ${p.aliases}`;
// Retrieval filter: the search query can hold several messages (e.g. "150ml"
// earlier, "250ml" now), so a product passes if it has ANY requested size of
// each unit it carries. sizeMatch below stays strict for a single item's text.
export function sizeCompatible(query, text) {
  const want = sizeTokens(query);
  const have = sizeTokens(text);
  return [...new Set(want.map((s) => s.match(/[a-z]+$/)[0]))].every((unit) => {
    const sizes = have.filter((x) => x.endsWith(unit));
    return sizes.length === 0 || sizes.some((s) => want.includes(s));
  });
}
export function sizeMatch(query, text) {
  return sizeTokens(query).every((s) => {
    const unit = s.match(/[a-z]+/)[0];
    const sizes = sizeTokens(text).filter((x) => x.endsWith(unit));
    return sizes.length === 0 || sizes.includes(s);
  });
}
