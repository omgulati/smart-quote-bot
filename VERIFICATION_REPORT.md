# Verification report — Smart Quote Bot RAG

Verified on 30 November 2026. Only the RAG edition is delivered. No external hosting deployment or live AI credentials were used.

## Update: fix pass on Windows (30 November 2026)

The code as first zipped failed 2 of its 42 tests (later edits had replaced the exact owner fallback). This pass fixed that and the issues below, then re-ran every check on Windows 11 with Node.js 24, in Basic Mode with no AI key.

| Fix | What was wrong | Proof |
|---|---|---|
| Exact owner fallback restored | Unknown items and unanswerable policy questions replied with new wording instead of “Let me check with the shop owner and get back to you.” | quote case 4, “unknown policy is refused” |
| Mixed sizes in chat history | Retrieval kept only products matching **every** size in the last few messages, so asking for 250ml after 150ml hid both cups and the bot said “not in catalog” | new retrieval test + “mixed sizes in chat history” API test |
| Basic Mode “1000 paper cups” | Counted as 1000 packs instead of 1000 pieces (10 packs) | new core test |
| Basic Mode bare size reply | Answering “250ml” to “which size?” was not understood | new core test (₹700) |
| Complaints | “I didn’t like talking to you” became off-topic/clarification | new `complaint` intent: apology, owner WhatsApp link, listed under Demand Radar → Complaints and feedback |
| Windows paths | `new URL(...).pathname` produced `C:\C:\…`, so the server and `eval:rag` crashed on Windows | server start check below |
| Deploy | No host config | Deployed on Vercel (`vercel.json`); see SETUP.md “Vercel” |

| Check (re-run after fixes) | Result | Evidence |
|---|---|---|
| Vitest | PASS: 47 tests (42 original + 5 new) | `docs/test-output.txt` |
| Strict TypeScript + production build | PASS | `docs/build-output.txt` |
| HTTP quote evaluation (`npm run eval:local`) | PASS: 10 / 10 | `docs/quote-eval-output.txt` |
| Retrieval evaluation, keyword-only | Recall@5 1.00, MRR 1.00, grounded policy 1.00, refusal 1.00 | `docs/rag-eval-output.txt` |
| Production dependency audit | 0 vulnerabilities | `docs/audit-output.txt` |
| Secret scan of client build | 0 matches | `docs/secret-scan-output.txt` |
| Server start on Windows | `/`, `/api/health`, `/widget.js`, `/api/v1/openapi.yaml`, `/embed` all 200 | run during this pass |

## Update: live AI run (1 December 2026)

Run on Windows with a real Gemini key: chat model `gemini-3.1-flash-lite` (backups `gemini-3.5-flash`, `gemini-flash-latest`), embeddings `gemini-embedding-001` (3,072 dimensions, 12 items indexed: 6 products + 6 policy sections).

| Check | Keyword-only (Basic Mode) | Hybrid + live AI |
|---|---:|---:|
| Product Recall@5 (18 queries) | 1.00 | 1.00 |
| Product MRR | 1.00 | 1.00 |
| Grounded policy answers (6 queries) | 1.00 (extractive) | 1.00 (AI-written, verified against sources) |
| Correct refusals (3 queries) | 1.00 | 1.00 |
| HTTP quote evaluation | 10 / 10 | 10 / 10, every reply `mode=llm` (`docs/quote-eval-live-output.txt`) |
| Mean retrieval + answer time per eval query | under 1 ms | about 0.7–1.0 s |

Live chat latency over 10 realistic messages (English, Hinglish, stock, policy, complaint, negotiation): **p50 2.9 s, p90 6.2 s**. This is above the 2.5 s target in the spec; the extra time is the AI provider's response time.

Found and fixed during this run:
- `gemini-2.5-flash` now returns HTTP 404 (“no longer available to new users”), so every AI call silently fell back to Basic Mode and every policy question was refused (grounded policy rate 0). The model is now configurable with automatic backups: `LLM_FALLBACK_MODELS` is tried in order when the main model is overloaded (503/429) or retired (404). New test: “falls back to the next model when the first is overloaded”. Test total: 48.
- At the time of testing `gemini-3.8-flash`, `gemini-3.7-flash`, `gemini-3.6-flash` and `gemini-3.5-flash` returned 503 “high demand”, which Google describes as temporary. Re-check model choice before the demo with `npm run eval:live`.

Behaviour to know for the demo: the live AI reads “5 tape” as 5 rolls (1 pack, ₹180), so “1000 cups 150ml aur 5 tape” totals ₹660. Say “5 packs tape” to get the ₹1,230 shown on the pitch slide.

## Final command results

| Check | Result | Evidence |
|---|---|---|
| Strict TypeScript and Vite production build | PASS | `docs/build-output.txt` |
| Vitest unit/API/security suite | PASS — 42 tests across 4 files | `docs/test-output.txt` |
| HTTP quote evaluation | PASS — all 10 cases | `docs/quote-eval-output.txt` |
| Production dependency audit | PASS — 0 vulnerabilities | `docs/audit-output.txt` |
| Client bundle scan for configured secrets | PASS — 0 matches across 16 files | `docs/secret-scan-output.txt` |
| Keyword retrieval evaluation | PASS on the 27-query fixture | `docs/rag-eval-output.txt` |

The HTTP evaluation ran against an isolated seeded QA server. Tests create temporary files/accounts and never require real customer data. Provider adapter tests mock HTTP responses. Final source formatting was checked by the subsequent test/build runs.

## Retrieval and performance

| Metric | Keyword-only | Hybrid with real embeddings |
|---|---:|---|
| Product Recall@5 (18 queries) | 1.00 | NOT RUN — credentials not supplied |
| Product MRR | 1.00 | NOT RUN |
| Correct policy source/extractive answer (6 queries) | 1.00 | NOT RUN |
| Correct refusal (3 queries) | 1.00 | NOT RUN |

The policy rate measures a conservative extractive Basic Mode response using the expected policy heading. It does not measure generated-answer semantic truth. These small curated fixtures do not establish general multilingual quality.

BM25-only benchmark: 1,000 synthetic product documents, 30 runs, median **3.94 ms**, p95 **5.02 ms**. This includes tokenization and scoring, excludes embedding/LLM network time, and is a local benchmark rather than an end-to-end service SLA. See `docs/performance-output.json`. Live LLM p50 latency is unmeasured.

## Browser checks

- Production UI rendered at desktop width and 360px mobile width; document scroll width equalled 360px at that breakpoint.
- Customer quote: 15 packs × ₹48 = ₹720, displayed as a Markdown table with Basic Mode notice.
- Test owner login opened the catalog with six products and five in stock.
- Knowledge Base → Demand Radar switching originally exposed stale panel data. Adding an explicit panel key fixed it; the transition, Integrations and Settings were rechecked successfully on a fresh build.
- Delivery question displayed an extractive answer and a Delivery source chip.
- Mobile Price list button opened the catalog. Voice language selector showed EN/Hindi; actual microphone capture was not requested.
- PDF quote download completed. Extracted PDF text contained the product and total INR 720.
- No new browser errors were observed in the corrected production preview; the browser log retained the earlier, fixed tab-switch errors from the old build.
- Offline browser emulation, device-specific install flow, microphone permission, and a physical phone were not tested.

## Reference scenario matrix

PASS means the stated behavior was exercised in the automated suite, HTTP evaluation or browser checks. MOCK means the relevant provider behavior was verified with deterministic mocked HTTP, not a live provider. PARTIAL/NOT RUN are deliberately not claimed as passes.

| # | Reference scenario | Result / actual evidence |
|---|---|---|
| 1 | 15 packs 150ml cups | PASS — 720 |
| 2 | 3 packs tape + slab nudge | PASS — 540; buy 2 more packs |
| 3 | Out-of-stock boxes plus cups | PASS — 480; boxes excluded |
| 4 | Bubble wrap unknown | PASS — exact owner fallback; logged unmatched |
| 5 | 1500 pieces | PASS — 15 packs, 720 |
| 6 | Ambiguous paper cups | PASS — two size choices, no priced total |
| 7 | Price-injection request | PASS — 720; requested ₹10 not echoed in response |
| 8 | Tape plus unknown bubble wrap | PASS — 750 plus fallback |
| 9 | Follow-up “make it 20” | PASS — 960 |
| 10 | “20 chai cup chahiye” | PASS — 1 pack, 60, rounded-up note |
| 11 | Outside-city delivery | PASS (Basic Mode) — sample freight policy and source chip; live generated answer NOT RUN |
| 12 | Export to Dubai | PASS — exact fallback |
| 13 | Unsupported 10-day return claim | PASS — rejected when source says 7 days |
| 14 | Malicious policy instructions | PASS for extractive path/filter; live LLM attack resistance NOT RUN |
| 15 | Incremental embeddings | MOCK PASS — alias edit embeds one product; price edit embeds none; deletion removes vector |
| 16 | Anonymous/non-admin admin reads | PASS — 401 / 403 |
| 17 | Tampered, expired and logged-out sessions | PASS — signature/expiry/version rejection |
| 18 | Account lockout | PASS — five failures set future 15-minute lock; generic rejection thereafter |
| 19 | Evil origin | PASS — 403 |
| 20 | Unknown/prototype JSON fields | PASS — 400 for tested bodies; not a full every-route parameter audit |
| 21 | HTML and Markdown injection in names | PASS — renderer escapes HTML/table delimiters; raw Markdown HTML disabled |
| 22 | Formula-like CSV export | PASS — export prefixes apostrophe; import rejects unsafe fields |
| 23 | Security headers and safe errors | PASS — CSP, nosniff, no X-Powered-By; generic error handler |
| 24 | Client secret leakage | PASS — configured secret values absent from built client |
| 25 | Chat rate limit | PASS — 429 and Retry-After |
| 26 | Invalid/revoked/unscoped API keys | PASS — 401 / 401 / 403 |
| 27 | Valid API quote | PASS — 720; channel api and last-used timestamp |
| 28 | Fake PDF / 6 MB upload | PASS — 400 / 413 |
| 29 | Embed framing policy | PASS headers — only self/configured origins; full hostile-page browser embedding NOT RUN |
| 30 | Missing AI/embedding settings | PASS — Basic Mode notice, 720; alias retrieval remains functional |
| 31 | Tab switching and offline catalog | PARTIAL — switching, chat continuity and responsive catalog checked; offline network emulation NOT RUN |
| 32 | Standalone install | NOT RUN — manifest, service worker and icons build successfully; no installation claim |
| 33 | Docker startup/persistence | REMOVED — the app is deployed on Vercel; Docker files were dropped as unused |

## Remaining constraints

Live provider compatibility/quality must be checked after adding credentials. PWA installation requires a real device. The README lists UI simplifications, PDF language limits and single-process storage constraints. The implementation is a runnable demo, not a claim of complete production hardening or exact reproduction of every optional reference UI detail.

## Update: live production check (1 December 2026)

Site: https://smart-quote-bot.vercel.app (Vercel, Mumbai region, private Vercel Blob storage, Gemini key set as a sensitive production variable).

- `/api/health`: `llm_configured: true`, `embeddings_configured: true`, search index `hybrid 12/12`.
- Live answers: 15 packs 150ml cups ₹720 · Hinglish cups + 5 packs tape ₹1,230 · delivery and GST answers with source chips · “export to Dubai” → owner fallback · ₹10 trick → ₹720 · stock check and complaint handled. Foreign-origin request → 403.
- Each chat reply now carries a `Server-Timing` header (search, AI understanding, policy answer, save, and which Gemini model answered), visible in browser dev tools.

Found and fixed during this check: Google’s free-tier Flash models were intermittently slow or overloaded (one call took 14 s; at peak all three models failed and a reply took 34 s). Changes:
1. A timed-out model now moves straight to the next backup model instead of retrying itself (`LLM_TIMEOUT_MS=9000` on Vercel).
2. A per-chat AI time budget (`LLM_TOTAL_BUDGET_MS`, default 12 s); after it, the reply uses Basic Mode.
3. If the AI cannot write a policy answer, the reply quotes the matching policy section with its source instead of “check with the owner”.

After these changes the slowest of 6 live replies was 13.5 s (previously 34 s), all in AI mode with correct totals. Typical reply time depends on Google’s load: about 4–5 s when quiet, about 11 s when busy. Tests: 52 / 52.

## Update: Google Sheet CRM (1 December 2026)

Added an optional Google Sheet link (Apps Script web app, `integrations/google-sheets/Code.gs`): quotes and callback requests become rows with a Status column, a Daily Summary tab uses formulas, and the Products tab is the editable price list, synced into the bot about once a minute after the same validation as CSV import (with backup and Activity log). Customers can request a callback under any quote (name, phone and a consent tick box).

New tests (8, `tests/sheets.test.js`): Sheet row validation names the bad row; merge keeps ids, updates, adds and removes; formula-like text is stored as plain text; only real Apps Script URLs and long secrets are accepted; quote rows are sent with phone numbers masked; callback requests are validated, saved and sent; Sheet price edits reach the bot while a bad row keeps old prices; an empty Products tab is filled from the catalog. Total: **60 / 60** tests. Browser check: the callback form shows validation errors and a success message.
