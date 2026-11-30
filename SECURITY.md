# Security and operational boundaries

This is a tested single-shop demo, not a security certification. Sample policies must be replaced before real customer use. No system prompt or numeric grounding check proves all generated prose is true.

| Risk | Mitigation | Implementation | Verification |
|---|---|---|---|
| Price manipulation | Price-blind catalog prompt, allowed IDs, integer-paise math | providers, chat, quoteEngine | Quote cases 1–10 and provider tests |
| Direct prompt injection | Structured output; model has no pricing tools | providers, schemas | Injection quote remains 720 |
| Indirect policy injection | Untrusted-source prompt, citations/numeric verifier, suspicious-source filtering | chat, groundingVerifier | Malicious document test; invalid durations rejected |
| Hallucinated policy facts | Refuse missing/invalid citations and unsupported numeric facts | groundingVerifier | Verifier tests; 27-query evaluation |
| Secrets exposed | Backend-only .env, public health excludes secrets, provider headers | config, providers | Mock adapter tests and bundle scan |
| Password theft/brute force | scrypt with unique salts, common-password policy, lockout, login limits | auth, app | Auth/API suite |
| Session forgery/reuse | HMAC, expiry, timing-safe signature, server token-version check | auth, app | Tamper/logout tests |
| CSRF | SameSite Strict cookie, allowed Origin/Referer, JSON body | security, app | Evil-origin test |
| Unauthorized admin access | Storage-backed user role recheck | app | Anonymous/non-admin 401/403 |
| XSS and Markdown injection | No raw HTML, table escaping, HTTPS-only Markdown links | renderQuote, App | Escape unit tests |
| Clickjacking | frame-ancestors none; embed-only origin allow-list | app | Header tests |
| API-key abuse | Hash-only storage, scopes, revocation, key-specific limits | app | API-key lifecycle test |
| CSV formula injection | Import validation and export escaping | schemas, csv | CSV tests |
| Malicious uploads | Size/extension/signature/UTF-8 checks, memory-only parsing | app | Spoofed PDF and 6 MB rejection |
| Cost abuse/outages | HTTP limits, timeouts, retry, daily provider caps, Basic Mode | providers, app | Retry/cap/rate tests |
| Data loss | Atomic rename, serial file queues, quarantine, ten catalog backups | store | Concurrent writes, quarantine and backup tests |
| Customer privacy | Email/phone masking, salted IP hashes, bounded logs | security, chat | Masking tests |
| Vulnerable packages | Committed lockfile, production audit | package-lock | Audit recorded in verification report |

Sessions use httpOnly, SameSite=Strict, Path=/api cookies; Secure is enabled in production. No bearer session is placed in browser localStorage. Password scrypt uses N=16384/r=8/p=1 and a 64-byte output. Logout revokes all current sessions for that user.

The log layer stores masked text and has 30-day/2,000-entry retention on write. API provider failures return generic messages, never upstream error bodies. The redact helper is tested; runtime logging is intentionally limited to safe startup messages. No raw provider or customer data is logged to console.

## Known limits and deviations from the reference

- JSON queues and budgets are in-process, not cross-process. Do not run multiple writers. No distributed rate limiting, two-factor authentication, password reset/email verification or multi-tenant isolation is implemented.
- The first signup becomes owner. Keep initial setup local, then disable signup. The lean PDF's `admin/admin123` and bearer-token shortcut were replaced with the shared secure cookie authentication.
- Numeric grounding is a conservative heuristic, not full entailment checking. It cannot prove that a supported number is used in the correct semantic relationship. Prompt-injection detection is defense in depth, not an absolute guarantee.
- Provider network tests use mocks. Real provider credentials, semantic quality, latency and embedding dimensions must be verified on the selected service.
- PDFs are parsed in the server process; production should isolate untrusted PDF parsing with CPU/memory limits.
- Browser history sent in chat is untrusted and never a source of prices. Basic Mode handles only simple phrases and quantity-only follow-ups; complex modifications need an LLM.
- Stock is an availability flag, not inventory reservation. Quotes are not invoices and do not add GST/freight automatically.
- No separate registration audit event, generalized per-route parameter schemas, or complete formal proof of all 49 reference security requirements is claimed. The verification report identifies tested behavior.
