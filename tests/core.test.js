import { describe, it, expect } from "vitest";
import cases from "../eval/quote-eval.json" with { type: "json" };
import { products, policy } from "../server/lib/seed.js";
import { basicParser } from "../server/lib/basicParser.js";
import { quoteEngine } from "../server/lib/quoteEngine.js";
import { renderQuote, escapeMd, fallback } from "../server/lib/renderQuote.js";
import { verifyAnswer } from "../server/lib/rag/groundingVerifier.js";
import { normalize } from "../server/lib/rag/textNormalize.js";
import { VectorIndex } from "../server/lib/rag/vectorIndex.js";
import { chunk } from "../server/lib/rag/chunker.js";
import { validateProducts, productSchema } from "../server/lib/schemas.js";
import { parseCsv, csvExport } from "../client/src/lib/csv.ts";
for (const [i, c] of cases.entries())
  it(`quote case ${i + 1}: ${c.message}`, () => {
    const intent = basicParser(c.message, products, c.history);
    const q = quoteEngine(intent, products);
    expect(q.grand_total).toBe(c.total);
    const output = renderQuote(q, intent);
    if (c.fallback) expect(output).toBe(fallback);
    if (c.choices) expect(q.choices).toHaveLength(c.choices);
    if (i === 6) expect(output).not.toContain("₹10");
    if (i === 1) expect(output).toContain("Buy 2 more packs");
    if (i === 9) expect(output).toContain("rounded up");
  });
it("strict input schemas reject unknown properties and invalid prices", () => {
  const { id, created_at, updated_at, ...p } = products[0];
  expect(productSchema.safeParse({ ...p, admin: true }).success).toBe(false);
  expect(productSchema.safeParse({ ...p, wholesale_price: 100 }).success).toBe(
    false,
  );
  expect(() => validateProducts([p, p])).toThrow();
});
it("CSV validates rows and prevents formula injection on export", () => {
  expect(
    parseCsv(
      "item_name,pack_size,retail_price,wholesale_price,min_wholesale_qty,stock_status\nCup,100 pcs,60,99,10,In Stock",
    ).errors.length,
  ).toBeGreaterThan(0);
  expect(csvExport([{ name: "=1+1" }])).toContain("'=1+1");
  expect(
    parseCsv(
      "\ufeffitem_name,pack_size,retail_price,wholesale_price,min_wholesale_qty,stock_status\nCup,100 pcs,₹60,48,10,yes",
    ).errors,
  ).toEqual([]);
});
it("normalizes sizes and Hinglish quantities", () =>
  expect(normalize("bees cups 150 ml 2 inch")).toBe("20 cup 150ml 2inch"));
it("vector cosine search ranks closest vectors", () => {
  const v = new VectorIndex();
  v.upsert("a", "product", [1, 0], "a");
  v.upsert("b", "product", [0, 1], "b");
  expect(v.search([0.9, 0.1], 1)[0].id).toBe("a");
  v.remove("a");
  expect(v.search([1, 0])[0].id).toBe("b");
});
it("chunker preserves headings and bounds", () => {
  const chunks = chunk(policy);
  expect(chunks.some((c) => c.heading === "Delivery")).toBe(true);
  expect(
    chunk("# Long\n" + "A sentence. ".repeat(200)).every(
      (c) => c.text.length <= 800,
    ),
  ).toBe(true);
});
it("grounding rejects invented duration and invalid citation", () => {
  const s = [{ text: "Returns within 7 days." }];
  expect(
    verifyAnswer(
      {
        answer: "Returns within 10 days [1]",
        citations: [1],
        answerable: true,
      },
      s,
    ),
  ).toBe(false);
  expect(
    verifyAnswer(
      { answer: "Returns within 7 days [1]", citations: [1], answerable: true },
      s,
    ),
  ).toBe(true);
  expect(
    verifyAnswer(
      { answer: "Free delivery", citations: [], answerable: true },
      s,
    ),
  ).toBe(false);
});
it("markdown escapes HTML and table delimiters", () => {
  expect(escapeMd("<img src=x onerror=alert(1)>")).not.toContain("<img");
  expect(escapeMd("a|b**c")).toBe("a\\|b\\*\\*c");
});
it("counts '1000 paper cups' as pieces and resolves a bare size reply", () => {
  const first = basicParser("I want to buy 1000 paper cups.", products, []);
  expect(first.items[0]).toMatchObject({ quantity: 1000, unit: "pieces" });
  expect(first.items[0].candidate_ids).toHaveLength(2);
  const answer = basicParser("250ml", products, [{ role: "user", content: "I want to buy 1000 paper cups." }]);
  const q = quoteEngine(answer, products);
  expect(q.grand_total).toBe(700); // 10 packs x ₹70 wholesale
});
it("recognises complaints instead of asking for clarification", () => {
  expect(basicParser("mujhe aapse baat karke accha nhi laga", products, []).intent).toBe("complaint");
});
