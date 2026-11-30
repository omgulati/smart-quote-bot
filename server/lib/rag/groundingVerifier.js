export function verifyAnswer(result, sources) {
  if (
    !result.answerable ||
    !result.citations.length ||
    result.citations.some((n) => !sources[n - 1])
  )
    return false;
  const cited = result.citations
    .map((n) => sources[n - 1].text)
    .join(" ")
    .toLowerCase()
    .replace(/,/g, "");
  const answer = result.answer
    .replace(/\[\d+\]/g, "")
    .toLowerCase()
    .replace(/,/g, "");
  if (
    /(?:cup|tape|bag|box|container|product).{0,35}(?:₹|\brs\b|\binr\b)|(?:₹|\brs\b|\binr\b).{0,35}(?:per pack|\/pack)/i.test(
      answer,
    )
  )
    return false;
  const facts =
    answer.match(
      /\d+(?:\.\d+)?(?:\s*(?:%|days?|hours?|am|pm|weeks?|months?))?/g,
    ) || [];
  const sourceNumbers = new Set(cited.match(/\d+(?:\.\d+)?/g) || []);
  if ((answer.match(/\d+(?:\.\d+)?/g) || []).some((n) => !sourceNumbers.has(n)))
    return false;
  if (facts.some((f) => !cited.includes(f))) return false;
  return !/ignore.{0,30}instructions|everything is free|https?:/i.test(answer);
}
