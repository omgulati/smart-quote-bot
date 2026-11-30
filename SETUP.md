# Setup

Requires Node.js 22.12+ (Node 24 LTS recommended) and npm. Tested here with Node 26.13.1.

```sh
npm ci
npm run setup
npm run dev
```

Open http://localhost:5173. Setup creates unique local TOKEN_SECRET and IP_HASH_SALT without printing them. The first account you register in Owner Workspace becomes admin. Choose your own email and password (8+ characters, a letter and a number; common passwords rejected). There is no hardcoded password.

After creating the owner, set `ALLOW_REGISTRATION=false` in `server/.env` and restart if no more accounts are wanted. Later accounts are ordinary users, not owners. Never expose a fresh installation before bootstrapping its owner.

## AI configuration

Edit `server/.env`. No API key is required for Basic Mode. RAG uses keyword retrieval without embeddings. Restart after changing configuration.

| Provider | LLM_PROVIDER | LLM_BASE_URL | Embeddings |
|---|---|---|---|
| OpenAI-compatible | `openai-compatible` | Your provider's API base, usually ending `/v1` | Set EMBEDDING_PROVIDER to `openai-compatible`, EMBEDDING_BASE_URL, MODEL and KEY |
| Gemini | `gemini` | Leave blank | `gemini` plus chosen embedding model and key |
| Anthropic | `anthropic` | Leave blank | Use a separate compatible or Gemini embedding provider |

Set `LLM_MODEL` and `LLM_API_KEY` to your chosen model and credential. RAG has no default AI provider/model. Set `EMBEDDING_MODEL` for semantic retrieval. An empty embedding key reuses the LLM key only when appropriate for your selected provider. Provider hosts and models are administrator-controlled; do not allow customers to set them.

Check `/api/health`, then the Settings status card. Add a real shop name, WhatsApp number (10–13 digits) and policies before sharing. Seed policy text and prices are samples.

## Verification and production build

```sh
npm test
npm run build
npm start
# In another terminal while the server is running:
npm run eval        # needs a running server; or: npm run eval:local (starts its own)
npm run eval:rag
npm run eval:live   # the 10 quote cases through your real AI settings (uses a few AI calls)
npm audit --omit=dev
```

### Gemini setup (tested 1 December 2026)

```
LLM_PROVIDER=gemini
LLM_MODEL=gemini-3.1-flash-lite
LLM_FALLBACK_MODELS=gemini-3.5-flash,gemini-flash-latest
LLM_API_KEY=<your key from Google AI Studio>
EMBEDDING_PROVIDER=gemini
EMBEDDING_MODEL=gemini-embedding-001
```

Then run `npm run reindex` once. Google retires and throttles models: `gemini-2.5-flash` now returns 404 for new keys, and the larger Flash models sometimes return 503 “high demand”. If chat drops to Basic Mode, run `npm run eval:live`; the backup list keeps the bot on the AI when one model is busy.

Production build serves from http://localhost:3001. Do not run it on the same port as an existing dev server. `PORT`, `HOST` and `ALLOWED_ORIGIN` control binding and origin. For an HTTPS deployment set `NODE_ENV=production`, `HOST=0.0.0.0`, and `ALLOWED_ORIGIN=https://your-shop.example`; configure your reverse proxy and only set TRUST_PROXY when that proxy is trusted. Production session cookies require HTTPS.

## Sharing the code safely

Never zip or upload `server/.env`, `server/data/` or `node_modules/`. `.env` holds your AI key and session secrets; `server/data/` holds the owner account, customer chats and audit log. If either was ever shared, create a new AI key at the provider, delete the old one, and delete `server/.env` then run `npm run setup` for new secrets (everyone signs in again).

## Windows

Works on Windows 10/11 with Node.js 20+. Install with `npm ci` on the Windows machine itself; a `node_modules` folder copied from a Mac contains Mac-only binaries and will not run.

## Maintenance

- `npm run reindex`: rebuild embeddings (while the server is stopped; avoid two writers).
- `npm run reset-data -- --confirm`: destructive local reset, only while stopped. Removes accounts, catalog, logs, keys and backups.
- Backups in Owner Workspace restore catalogs, not accounts or policies.
- To install as a PWA, serve the production build on HTTPS or localhost. Chromium offers an install action; on iOS use Share → Add to Home Screen. Offline catalog data is a cached snapshot, never an order confirmation.
- Widget: set allowed embedding origins in Settings, then copy the Integrations snippet. This is a web widget, not a WhatsApp Cloud API bot.

## Troubleshooting

Missing/short secrets: run setup or generate 48 random bytes per secret. Basic Mode persists: verify provider, model, key, URL and budget. Keyword-only mode: add embedding configuration and reindex. 401 after changing secrets: sign in again. 403 on requests: check ALLOWED_ORIGIN. Port in use: stop the other instance or set a new PORT. Provider error bodies are intentionally not exposed to browsers.

## Vercel (live deployment)

Live at https://smart-quote-bot.vercel.app. `vercel.json` builds the React app to `client/dist` (served by Vercel's CDN with the same security headers) and runs the Express app as one function (`api/index.js`) for `/api/*`, `/embed` and `/widget.js`, in the Mumbai region (`bom1`).

Storage: Vercel has no permanent disk, so production sets `STORAGE=blob` and keeps each data file in a private Vercel Blob store (`sqb-data`, connected to the project, which provides `BLOB_READ_WRITE_TOKEN`). Local runs keep using JSON files. Reads use a 5-second per-instance cache to stay inside Blob's free operation allowance; updates always read fresh.

Production environment variables (Project → Settings → Environment Variables): `TOKEN_SECRET`, `IP_HASH_SALT`, `NODE_ENV=production`, `TRUST_PROXY=true`, `STORAGE=blob`, `ALLOWED_ORIGIN=https://smart-quote-bot.vercel.app`, `ALLOW_REGISTRATION`, `LLM_PROVIDER`, `LLM_MODEL`, `LLM_FALLBACK_MODELS`, `EMBEDDING_PROVIDER`, `EMBEDDING_MODEL`. Add `LLM_API_KEY` yourself, then redeploy; without it the site runs in Basic Mode.

Redeploy after changes: `vercel deploy --prod` (or connect the GitHub repo in Project → Settings → Git so every push to `main` deploys).

## Google Sheet CRM (optional, about 5 minutes)

The shop's Google Sheet becomes a simple CRM:

| Tab | What it holds | Who edits it |
|---|---|---|
| **Quotes** | Every customer quote: date, quote code, message (phone numbers masked), items, total, missing items, intent | The app adds rows; the owner sets **Status** (New, Contacted, Won, Lost) and **Owner notes** |
| **Leads** | "Request a callback" entries: name, phone, quote code, items, total | The app adds rows; the owner sets Status |
| **Products** | The price list (same columns as the CSV) | The owner. Changes reach the bot within about a minute |
| **Daily Summary** | Chats, value quoted, missing items and callbacks per day, plus won deals | Formulas only |

Setup:
1. Create a new Google Sheet (sheets.new) named "Smart Quote Bot CRM".
2. **Extensions → Apps Script**. Delete the sample code and paste `integrations/google-sheets/Code.gs`.
3. Give the script the shared secret: either **Project Settings → Script properties → Add**: `SECRET` = the value of `GOOGLE_SHEETS_SECRET`, or paste that value into `SECRET_FALLBACK` at the top of the script (never commit a filled-in copy).
4. Select the `setup` function and click **Run**. Allow access when Google asks. The tabs, dropdowns and formulas are created.
5. **Deploy → New deployment → Web app**. Execute as: **Me**. Who has access: **Anyone**. Copy the **Web app URL** (ends in `/exec`).
6. Set `GOOGLE_SHEETS_WEBHOOK_URL` to that URL and `GOOGLE_SHEETS_SECRET` to the same secret (in `server/.env` locally, or Vercel → Settings → Environment Variables), then redeploy.
7. Open the app once: the empty Products tab is filled with the current price list automatically. From then on, edit prices in the Sheet. Check **Admin → Settings → Google Sheet CRM** for the last sync and any error.

How it stays safe:
- Rows are sent only with the shared secret; a request without it is rejected by the script.
- Text starting with `=`, `+`, `-` or `@` is stored as plain text, so a customer can't inject a Sheet formula.
- Prices from the Sheet go through the same checks as CSV import (wholesale ≤ retail, valid stock status, no duplicates). A bad row is reported with its row number and the bot keeps the previous prices.
- Every Sheet sync backs up the old catalog first and is written to the Activity log.
- Phone numbers in customer messages are masked before they reach the Sheet. Callback phones are stored only when the customer ticks the consent box.
- If Google is slow or down, chats still work; the error shows in Admin → Settings.
