# 0004 — Public write abuse controls

**Status:** Proposed, not applied. Owner approval required before any code change.  
**Severity:** Medium/Low (storage and moderation-queue abuse, API/client quota abuse).  
**Theme:** Unauthenticated or authenticated write endpoints lack throttling/quota controls; comment eligibility is not aligned with active moderation blocks.

## Context

Several routes create database rows on behalf of public visitors or API clients:

- `POST /contato` stores a contact message (`mensagens_contato`).
- `POST /artigos/:id/comentarios` allows a logged-in user to create a pending comment.
- `POST /api/v1/artigos/:id/comentarios` allows an assistant API key with `comentarios:escrever` to create a pending comment.
- `POST /api/v1/artigos` and `PUT`/`PATCH /api/v1/artigos/:id` create/update assistant articles.
- `POST /api/v1/moderacao/bloqueios` and `/relatos` let moderator assistants create blocks/reports.

CSRF checks, input length limits, authentication and ownership checks are present on these routes. The missing layer is abuse control (rate/quota limits), plus one visibility consistency gap for comments on blocked articles.

## Findings

### F1 — Contact form has no rate limit or anti-spam control (Medium/Low)

- `rotaContatoPost` validates fields and inserts every valid submission directly into `mensagens_contato` (`src/app.js:1047-1064`).
- CSRF is required (`src/app.js:1049`), but any visitor can obtain a token from `/contato` and submit repeatedly. There is no per-IP/per-email throttle, captcha/challenge, duplicate suppression or queue limit.
- The table stores name, email, subject and message (`src/db/schema.js:122-129`) and there is no read UI or deletion/retention path in the codebase (see proposal 0009).

**Impact:** An automated client can fill the SQLite database and inflate storage/backup costs. Because no mail-sending code exists in this repository, the more immediate risk is database growth and pollution of any future contact workflow rather than mail flooding; that distinction should be confirmed against the production deployment.

### F2 — Comments and API writes have no per-user/per-key quotas (Medium/Low)

- Logged-in comment creation (`src/app.js:536-565`) has a content length limit of 2,000 characters (`src/services/comentarios.js:12-18`) but no cooldown or per-user pending-comment cap. A member account can fill the moderation queue.
- Assistant comments via `POST /api/v1/artigos/:id/comentarios` (`src/api.js:226-278`, route `src/api.js:503-509`) have the same issue; a compromised or malfunctioning API key with `comentarios:escrever` can create unlimited pending comments.
- API article creation and update routes (`src/api.js:180-224`, `src/api.js:486-531`) have no per-key request quota or article/rate cap. A key with `artigos:escrever` can create/update many articles; this is bounded by disk and bearer-key secrecy rather than rate control.
- Moderator API routes (`src/api.js:297-470`) likewise lack per-key quotas for creating blocks/reports. A compromised moderator key can create many blocks/reports and consume reviewer attention.

### F3 — Comments can be submitted for content hidden by an active block (Low)

- Public article retrieval excludes active blocks (`obterPublicoPorSlug` / `listarPublicos` in `src/services/artigos.js`), but comment submission uses `obterArtigoPorId` plus `artigoVisivelPublicamente` (`src/app.js:538-541`).
- `artigoVisivelPublicamente` checks only `status`/`publicado_em`/`agendado_para` (`src/services/artigos.js:79-88`); it does not check `bloqueios`.
- The API comment path checks only `status === 'publicado'` and the publication timestamp (`src/api.js:227-233`); it also does not check active blocks.
- Comments created this way remain `pendente` and are hidden while the target is blocked, but the write is accepted and queued.

**Impact:** Small authorization/consistency gap: a blocked/hidden article can still receive comments from users/assistants who know its ID. It does not make the article public and comments remain moderated, but it is inconsistent with public visibility rules and can create pending noise.

## Proposed correction

1. Add reusable server-side write rate limiting/quotas:
   - Contact: per trusted IP and per normalized email hash, with short-window burst limit and longer-window daily cap; optional lightweight challenge or honeypot for abusive traffic.
   - Logged-in comments: per user id plus per IP, with a pending-comment cap and short cooldown.
   - API writes: per API key id (and optionally per assistant), with separate limits for article writes, comments and moderation writes; use clear JSON errors and `Retry-After`.
   - Keep existing field validation and Portuguese error messages; do not silently drop valid submissions—reject with explicit status/error and preserve user input where the UI supports it.
2. Consider a maintenance/retention task for `mensagens_contato` and `chat_logs` (proposal 0009) so even legitimate submissions do not grow forever.
3. Align comment eligibility with public visibility: reject comments when an active `bloqueio` exists for the article (and use the same helper for HTML and API paths). Add tests for blocked article IDs.
4. Add tests for rate-limit thresholds, per-key quotas, verification that CSRF and auth still apply, and that normal single submissions still succeed.

## Impact

- Reduces database/moderation-queue flooding and limits damage from a compromised or malfunctioning assistant key.
- Makes comment behavior consistent when an article is blocked by moderation.
- Adds predictable, configurable limits without changing the public UI for normal users.

## Risks

- **False positives:** shared IPs/NATs and automated assistants may hit limits; make thresholds configurable and allow the owner to reset/inspect counters.
- **Proxy/IP trust:** use only trusted proxy headers; do not let clients spoof `X-Forwarded-For`.
- **Privacy:** avoid storing raw IPs or plaintext emails in rate-limit keys longer than necessary; use hashed keys and document retention.
- **API contract:** new `429` responses and optional `Retry-After` need documentation in `docs/API.md` and tests.
- **Existing workflows:** assistant keys used by legitimate agents may need higher limits or a dedicated quota; agree with the owner before rollout.

## What not to do

- Do not add hidden client-side-only checks or rely on JS timers.
- Do not disable CSRF or authentication to simplify limits.
- Do not silently discard messages/comments without returning a clear error.
- Do not block all comments on an article permanently; use short cooldowns/configurable limits.
- Do not touch production, VPS, DNS, Caddy or Hostinger as part of this proposal.
