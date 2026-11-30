# Architecture

The AI understands, the code calculates.

```mermaid
flowchart LR
  Customer --> Validation
  Validation --> BM25
  Validation --> Embeddings
  BM25 --> Fusion[RRF and size filter]
  Embeddings --> Fusion
  Fusion --> Intent[Price-blind intent extraction]
  Intent --> Schema[Schema and ID validation]
  Schema --> Engine[Integer-paise quote engine]
  Fusion --> Policy[Policy answer and grounding verifier]
  Engine --> Renderer
  Policy --> Renderer
  Renderer --> React
```

```mermaid
flowchart LR
  Edit[Catalog or knowledge change] --> Hash[Hash price-free text]
  Hash --> Queue[Serial embedding queue]
  Queue --> Provider
  Provider --> Vectors[Normalized vectors]
  Vectors --> Disk[Atomic JSON persistence]
```

| Module | Responsibility |
|---|---|
| `server/app.js` | HTTP routes, auth/role/origin checks, rate limits, uploads |
| `server/lib/chat.js` | Retrieval, provider fallback, allow-list, quote and policy response, masked logging |
| `basicParser.js`, `quoteEngine.js`, `renderQuote.js` | Pure parsing, money calculation and escaped Markdown |
| `rag/` | Normalization, BM25, cosine search, RRF, chunks, incremental indexing and fact checks |
| `providers.js` | OpenAI-compatible, Gemini and Anthropic LLM adapters; compatible/Gemini embeddings |
| `store.js`, `repo/` | File repository, atomic writes, queues, quarantine and backups |
| `auth.js`, `security.js`, `schemas.js` | Passwords/sessions, masking/redaction, request validation |
| `client/src/App.tsx` | Customer, catalog, knowledge, insights, integrations and settings UI |
| `client/src/lib/` | Typed API access, CSV validation, PDF export and shared data types |

The implementation consolidates routes and UI panels rather than creating the master prompt's full one-file-per-component tree.

```mermaid
flowchart LR
  Channels[Web / Widget / WhatsApp webhook] --> API[Multi-tenant API]
  API --> DB[PostgreSQL and pgvector]
  API --> Redis[Redis limits and cache]
  API --> Jobs[Background indexing queue]
  Jobs --> Providers[LLM and embedding providers]
```

The last diagram is a future scaling plan, not implemented infrastructure. Current JSON storage is single-process/single-shop. Use one server process per data directory. Daily AI budgets and rate-limit counters reset on restart.
