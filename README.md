# Smart Quote Bot

An AI-assisted quote desk for an Indian packaging wholesaler. Customers ask for products and quantities; the server calculates pack conversions, wholesale slabs and totals from the current catalog. The AI understands, the code calculates.

This delivery contains **only the RAG app**, as requested. It runs without AI credentials in clearly labelled Basic Mode with keyword retrieval. Provider adapters and semantic retrieval are implemented; no live AI service has been verified without credentials.

## Start here

```sh
npm ci
npm run setup
npm run dev
```

Open **http://localhost:5173**. Create your own owner account in Owner Workspace. The first account becomes admin. See [SETUP.md](SETUP.md) for configuration, security and deployment instructions. Live: https://smart-quote-bot.vercel.app Generated secrets and runtime data are excluded from the ZIP.

To run the included production UI instead: `npm start` after installation and setup. To regenerate it: `npm run build`.

## Implemented

- Customer chat with Markdown quote tables, stock checks, ambiguous-size choices, piece-to-pack rounding and wholesale nudges. English/Hinglish simple parsing works offline from AI services; broader language understanding uses your configured LLM.
- Strict, price-blind intent extraction with OpenAI-compatible, Gemini and Anthropic adapters, timeouts, retries and daily caps.
- BM25 keyword search, vector cosine search, reciprocal-rank fusion, size filtering, price-free indexing, incremental embeddings and keyword fallback.
- Policy documents from Markdown/TXT/PDF, source chips, conservative citation/numeric validation and explicit refusal when unsupported.
- Owner login, catalog CRUD, stock toggles, CSV validation/import/export, bulk price changes and ten automatic catalog backups.
- Knowledge editor, retrieval debugger, index status, Demand Radar, masked conversations and activity history.
- Scoped, hashed, revocable API keys; server-to-server quote/ask/catalog API; website chat widget with framing allow-list.
- PDF quote and transcript downloads, text transcript, WhatsApp sharing when a shop number is configured, English/Hindi speech-input selector, PWA manifest/service worker and offline catalog cache.
- Google Sheet CRM (optional): every quote and callback request becomes a row with a Status column (New, Contacted, Won, Lost), a Daily Summary tab, and prices the owner edits in the Sheet reach the bot within about a minute after the same validation as CSV import. Customers can ask for a callback under any quote.
- Vercel deployment, sample data, setup instructions, architecture notes, tests and evaluation scripts.

## Verification

The final results are in [VERIFICATION_REPORT.md](VERIFICATION_REPORT.md), including the reference's 33 scenarios. Do not interpret a mocked provider test as a successful live AI call.

Keyword evaluation uses 27 labelled queries: 18 products, 6 policies and 3 refusals. Current results: Recall@5 **1.00**, MRR **1.00**, policy-source success **1.00**, correct-refusal rate **1.00**. This small sample is a regression fixture, not a broad accuracy benchmark. No hybrid quality result is reported without real embedding credentials.

Automated checks: `npm test`; quote HTTP evaluation against a running server: `npm run eval` (or `npm run eval:local`, which starts a throwaway server itself); retrieval evaluation: `npm run eval:rag`; production dependency scan: `npm audit --omit=dev`.

## Assumptions and scope differences

- This is one shop per installation. JSON storage is for one server process, not a multi-instance production cluster.
- Secure owner-created accounts replace the PDF's hardcoded demo password. The first-registration bootstrap should be completed locally before internet exposure.
- React 18/Express are retained. Current installed tooling requires Node 22.12+; Node 24 LTS is recommended. The route/UI implementation uses consolidated modules rather than the reference's exact component-by-component folder tree.
- `multer` is added for bounded in-memory knowledge uploads, as allowed by the reference. All installed dependencies are pinned and a lockfile is included. Prettier was used as a one-time development formatter, not a runtime dependency.
- Sample shop details, rates and policies are illustrative. Replace them before real use. Totals exclude taxes and freight; quotes do not reserve stock or issue invoices.
- Basic Mode is deliberately limited. Complex multi-turn edits and Hindi interpretation need a configured LLM. Unknown items never receive invented prices.
- PDF output uses built-in Latin fonts and an INR label; non-Latin transcript text should be downloaded as UTF-8 `.txt` to preserve it. A fully shaped multilingual PDF font pipeline is not included.
- The UI implements a simpler catalog toolbar, whole-catalog bulk pricing and basic demand summaries. Advanced selected-row bulk actions, multi-field sorting/filtering, detailed demand analytics and full modal-focus behavior from the master prompt are not all reproduced.
- Web Speech and install prompts depend on browser support and HTTPS. No standalone PWA install or offline browser emulation was performed here.
- Live on Vercel: https://smart-quote-bot.vercel.app. No direct WhatsApp Cloud API bot, multi-shop SaaS or billing is included.

## Documentation

- [Setup](SETUP.md)
- [Security and known limitations](SECURITY.md)
- [Architecture](docs/ARCHITECTURE.md)
- [API guide](docs/API.md) and [OpenAPI schema](docs/openapi.yaml)
- [Three-minute demo](DEMO_SCRIPT.md)
- [Provided product brief](docs/PROJECT_BRIEF.md)
- [Provided master prompt](docs/REFERENCE_MASTER_PROMPT.md)

The last two files preserve user-supplied reference material. Their market figures, absolute guarantees and planned feature claims were not independently verified; they are not a statement that every reference requirement has shipped.

## Screenshots and roadmap

For a demo screenshot, open the customer chat at desktop width, ask “Price for 15 packs of 150ml paper cups?”, and capture the ₹720 quote. The mobile layout was checked at 360px. Owner screenshots should use sample data only and never display a newly generated API key.

Next production steps: live-provider evaluation, broader multilingual fixtures, isolated PDF parsing, persistent distributed quotas, Postgres/pgvector, Redis rate limits, background jobs and explicit tenant isolation.
