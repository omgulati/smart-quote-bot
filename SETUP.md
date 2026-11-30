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

```sh
docker compose up --build
```

Compose deliberately uses development cookie mode for its local HTTP demo and a named volume for data. For internet hosting use HTTPS and NODE_ENV=production. The Docker image defaults to production. Docker execution was not tested on this machine because Docker is unavailable.

Persistent hosts such as Render/Railway require an attached disk at `/app/server/data` (or set DATA_DIR). Ephemeral filesystem/serverless hosts lose JSON data. These deployment instructions are guidance; no hosting deployment has been made.

### Render (one-click Blueprint)

`render.yaml` describes the whole service. Push the project to GitHub (without `server/.env` or `server/data/`), then in Render choose **New → Blueprint** and pick the repo. Render generates `TOKEN_SECRET` and `IP_HASH_SALT`; it asks you for `ALLOWED_ORIGIN` (your `https://…onrender.com` URL) and the optional AI settings. The 1 GB disk keeps products, accounts and logs across restarts and needs a paid Starter instance; on the free plan delete the `disk` block and expect data to reset on every restart. After you create the owner account, set `ALLOW_REGISTRATION=false`.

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

Storage: Vercel has no permanent disk, so production sets `STORAGE=blob` and keeps each data file in a private Vercel Blob store (`sqb-data`, connected to the project, which provides `BLOB_READ_WRITE_TOKEN`). Local runs, Docker and Render keep using JSON files. Reads use a 5-second per-instance cache to stay inside Blob's free operation allowance; updates always read fresh.

Production environment variables (Project → Settings → Environment Variables): `TOKEN_SECRET`, `IP_HASH_SALT`, `NODE_ENV=production`, `TRUST_PROXY=true`, `STORAGE=blob`, `ALLOWED_ORIGIN=https://smart-quote-bot.vercel.app`, `ALLOW_REGISTRATION`, `APP_EDITION=rag`, `LLM_PROVIDER`, `LLM_MODEL`, `LLM_FALLBACK_MODELS`, `EMBEDDING_PROVIDER`, `EMBEDDING_MODEL`. Add `LLM_API_KEY` yourself, then redeploy; without it the site runs in Basic Mode.

Redeploy after changes: `vercel deploy --prod` (or connect the GitHub repo in Project → Settings → Git so every push to `main` deploys).
