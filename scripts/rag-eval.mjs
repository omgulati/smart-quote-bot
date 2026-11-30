import { performance } from "node:perf_hooks";
import { loadConfig } from "../server/config.js";
import { createApp } from "../server/app.js";
import cases from "../eval/rag-eval.json" with { type: "json" };
import { answerPolicy } from "../server/lib/chat.js";
import { basicParser } from "../server/lib/basicParser.js";
import { quoteEngine } from "../server/lib/quoteEngine.js";
const { repo, retriever, providers } = await createApp(loadConfig());
const products = await repo.read("products");
let hits = 0,
  total = 0,
  rr = 0,
  refused = 0,
  refusals = 0,
  grounded = 0,
  policies = 0;
const start = performance.now();
for (const c of cases) {
  const result = await retriever.search(c.query);
  if (c.id) {
    total++;
    const rank = result.products.findIndex((p) => p.id === c.id) + 1;
    if (rank && rank <= 5) hits++;
    if (rank) rr += 1 / rank;
  } else if (c.heading) {
    policies++;
    const a = await answerPolicy(c.query, result, providers);
    if (a.answerable && a.sources.some((s) => s.heading === c.heading))
      grounded++;
  } else {
    refusals++;
    const a = /export/.test(c.query)
      ? await answerPolicy(c.query, result, providers)
      : null;
    const q = quoteEngine(basicParser(c.query, products), products);
    if (
      a
        ? !a.answerable
        : !q.lines.length && !q.cards.length && !q.choices.length
    )
      refused++;
  }
}
console.log(
  JSON.stringify(
    {
      mode: retriever.status().mode,
      queries: cases.length,
      productRecallAt5: hits / total,
      MRR: rr / total,
      groundedPolicyRate: grounded / policies,
      correctRefusalRate: refused / refusals,
      meanRetrievalAndAnswerMs: (performance.now() - start) / cases.length,
      hybridComparison: providers.configured("EMBEDDING")
        ? "Configured provider measured"
        : "NOT RUN: no embedding credentials supplied",
    },
    null,
    2,
  ),
);
