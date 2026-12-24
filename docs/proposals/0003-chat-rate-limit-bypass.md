# 0003 — Chat rate limit bypass and abuse controls

**Status:** Proposed, not applied. Owner approval required before any code change.  
**Severity:** Medium/High (external model spend and availability); Low for log growth.  
**Theme:** The public chat limit is keyed to a cookie-derived CSRF token, so it can be bypassed by cycling cookies; expensive work happens before the limit check.

## Context

`POST /chat` is public and calls an external AI provider through `ragmotor`. The application intends to limit each visitor (default 8 requests per 10 minutes, configurable by `CHAT_LIMITE_POR_VISITANTE` and `CHAT_JANELA_MINUTOS`). The existing decision record `docs/decisions/2026-12-22-faq-chat-assistente.md` states that a visitor is identified by a SHA-256 hash of the CSRF token; `chat_logs` stores only the hash, date, result, number of excerpts and duration.

The audit confirmed that the CSRF check itself is present and that the model output/direct-link filters are implemented. The issue is the identity used for the quota, plus the order of operations before quota enforcement.

## Findings

### F1 — Visitor limit can be reset by obtaining a new CSRF cookie (Medium/High)

- `rotaChatPost` computes `visitanteHash = sha256('chat:' + ctx.csrf)` (`src/app.js:783`).
- For anonymous visitors, `ctx.csrf` comes from the `aideblog_csrf` cookie; if the cookie is missing or does not match the token format, `garantirCsrf` generates a new 24-byte random token and sets a new cookie (`src/lib/http.js:96-104`, called from `src/app.js:105`).
- The request is accepted whenever the submitted token matches this token (`src/app.js:776-782`). Nothing binds the token to an IP address, account, browser session or server-side visitor record.
- An attacker can request a page or `/faq.json` to get a fresh cookie/token, then send requests with each new identity. In the current design, each new token starts with zero usage in `chat_logs`.
- `contarUsoNaJanela` and `calcularEsperaSegundos` only query `chat_logs` by `visitante_hash` (`src/services/chat.js:1124-1149`). There is no per-IP, global, or provider-budget cap in the code.

**Impact:** An automated client can bypass the intended per-visitor limit and generate arbitrary provider requests, consuming paid model quota, exhausting provider limits and degrading service for real visitors. It also inflates `chat_logs` indefinitely.

### F2 — Expensive parsing/sanitization and logging happen before or despite the limit (Low/Medium)

- `rotaChatPost` parses up to 1 MiB of JSON (`src/lib/http.js:6`, `src/lib/http.js:16-27`, `src/app.js:765-774`) before any rate-limit decision.
- Inside `gerarRespostaChat`, message validation and `sanitizarContextoChat(contextoPuro)` run before the quota check (`src/services/chat.js:1227-1239`). The sanitizer maps over client-supplied `topicos_sugeridos`/`topicos` arrays before taking the last 12 (`src/services/chat.js:123-171`), so a large JSON context can cause avoidable CPU work.
- Every request, including rejected/limited ones, writes a row to `chat_logs` (`src/services/chat.js:1249`, `src/services/chat.js:1107-1118`). With cookie cycling and repeated requests, this amplifies both provider abuse and database growth.
- `chat_logs` has no cleanup path in `src/` (see proposal 0009).

## Proposed correction

1. Move admission control to the start of `rotaChatPost`/`gerarRespostaChat`, before context sanitization and provider setup. Enforce message length and body-size checks there.
2. Replace the CSRF-token-only identity with a rate-limit key that cannot be reset by the visitor alone:
   - Use a trusted client IP key (or a salted/hashed IP with a documented retention period) behind an explicitly trusted proxy configuration.
   - Optionally combine it with a server-issued visitor/session identifier, not a client-mintable cookie value.
   - Keep the CSRF token check for form protection; do not remove it.
3. Add a global provider budget/circuit breaker and per-IP burst limits in addition to the existing per-visitor limit. When the budget is exhausted, return a clear Portuguese 429/503 response with `Retry-After` and do not call the provider.
4. Bound context processing explicitly: cap the number and total bytes of history items and suggested topics before mapping over them; ignore oversized context early.
5. Log only minimal metadata; apply a retention/deletion policy to `chat_logs` (see proposal 0009). Avoid logging question text, response text, API keys, raw IPs or tokens.
6. Add tests that create many different CSRF tokens from the same client/IP and still hit the configured limit; verify the per-visitor behavior for normal users, `Retry-After`, no provider call when limited, and bounded context processing.

## Impact

- Prevents cheap quota bypass and protects provider cost and availability.
- Reduces CPU/DB amplification from oversized or repeated requests.
- Keeps the existing UX and Portuguese error messages while making limits enforceable.

## Risks

- **Privacy:** storing IP addresses or hashes changes the privacy posture. Use a short retention window, a clear purpose and update the privacy policy/decision records with owner approval.
- **Shared IP/NAT:** university, office or mobile-carrier NAT users may share limits. Use reasonable thresholds and distinguish bursts from sustained abuse.
- **Proxy correctness:** `X-Forwarded-For` must only be trusted from a configured trusted proxy; otherwise attackers can spoof IPs.
- **Provider cost:** a global budget must be tuned with the owner's actual provider limits; do not expose provider quota details in visitor-facing responses.
- **Existing tests/decisions:** current chat tests assert the CSRF-cookie hash behavior; update them intentionally with the owner's decision.

## What not to do

- Do not keep the limit keyed only to a cookie value that anyone can mint or clear.
- Do not test the limit after calling the model or after performing unbounded context work.
- Do not remove CSRF validation, the model output gate or the existing safe-link allowlist.
- Do not log raw questions or credentials to compensate for the limit.
- Do not touch production, VPS, DNS, Caddy or Hostinger from this proposal.
