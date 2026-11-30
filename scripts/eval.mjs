import cases from "../eval/quote-eval.json" with { type: "json" };
const base = process.env.EVAL_URL || "http://localhost:3001";
let failed = 0;
for (const [i, c] of cases.entries()) {
  const r = await fetch(base + "/api/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: process.env.EVAL_ORIGIN || "http://localhost:5173",
    },
    body: JSON.stringify({ message: c.message, history: c.history || [] }),
  });
  const data = await r.json();
  const ok = r.ok && data.quote?.grand_total === c.total;
  console.log(
    `${ok ? "PASS" : "FAIL"} ${i + 1} expected=${c.total} actual=${data.quote?.grand_total} mode=${data.mode}`,
  );
  if (!ok) failed++;
}
process.exitCode = failed ? 1 : 0;
