# Smart Quote Bot API

The browser uses same-origin `/api` routes. Admin sessions are httpOnly cookies. POST, PUT, PATCH and DELETE requests require JSON and a matching Origin. Knowledge uploads use multipart/form-data.

## Server-to-server integration
Create a key in Owner Workspace → Integrations. Copy it once; only its hash is stored. Scopes: `quote`, `ask`, `catalog:read`. A key permits 60 requests/minute and shares the installation's AI budgets. Never embed a key in browser code. Use the widget for websites.

```sh
curl http://localhost:3001/api/v1/quote \
  -H "Authorization: Bearer $SQB_API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"message":"15 packs of 150ml cups"}'
```

```js
// Run on your server, not in a webpage.
const response = await fetch(`${process.env.SQB_URL}/api/v1/quote`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.SQB_API_KEY}` },
  body: JSON.stringify({ message: '15 packs of 150ml cups', history: [] })
});
if (!response.ok) throw new Error(`Quote request failed (${response.status})`);
const quote = await response.json();
```

- `POST /api/v1/quote`: `{message, history?}` → `{reply, mode, notice, intent, quote, sources}`. Monetary quote fields are rupees; internal calculations are integer paise.
- `POST /api/v1/ask`: `{question}` → `{answer, answerable, sources}`.
- `GET /api/v1/products`: live product array including prices.
- `GET /api/v1/openapi.yaml`: machine-readable specification.

HTTP errors: 400 invalid input, 401 missing/invalid/revoked credential, 403 origin/role/scope failure, 404 missing resource, 413 upload too large, 429 rate limit (Retry-After), 500 internal failure. Bodies are `{error: string}`; no provider bodies or stacks.

Public reads: `/api/health`, `/api/products`, `/api/settings`, `/api/catalog-meta`. Chat: `/api/chat` (15/min/IP). Login: 10/15 min/IP. Registration: 5/hour/IP. KB uploads: 20/hour/IP. All API requests also share a 300/15 min/IP ceiling.

## Website widget

```html
<script src="https://your-shop.example/widget.js" async></script>
```

Add the embedding website origin in Settings. Admin pages refuse framing; only `/embed` permits configured origins. API keys are not required by the widget. Browser speech may require an iframe microphone permission; text chat remains available.
