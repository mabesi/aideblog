# Security audit — proposals index

Audit date: 2026-12-23  
Repository: `/home/plinio/Projetos/Web/aideblog`  
Audited commit: `c72353f` (`feat: amplia base da auditoria e corrige interface pública (AB-040)`)  
Mode: read-only static review plus local in-memory verification (no application changes, no production access).

## Status and approval boundary

Nothing in this directory is an applied fix. Every change below requires recorded owner approval before implementation. No production publish, VPS, DNS, Caddy, Hostinger, `.env`, key or production database action was performed during the audit, and none should be performed from these proposals alone.

## Proposals

| Proposal | Theme | Severity | Status |
| --- | --- | --- | --- |
| [0001 — Authentication abuse protection and password limits](./0001-authentication-abuse-and-password-limits.md) | Login brute force, timing and synchronous scrypt CPU abuse | High if internet-facing; Medium on a restricted network | Proposed, awaiting owner approval |
| [0002 — Open redirect and URL validation](./0002-open-redirect-and-url-validation.md) | Login `proximo` open redirect and backslash URL bypasses | Medium / Low | Proposed, awaiting owner approval |
| [0003 — Chat rate limit bypass and abuse controls](./0003-chat-rate-limit-bypass.md) | Visitor limit keyed to a recyclable CSRF cookie; pre-limit work and logging | Medium / High (provider cost/availability) | Proposed, awaiting owner approval |
| [0004 — Public write abuse controls](./0004-public-write-abuse-controls.md) | Unthrottled contact, comments, API writes and moderation actions; blocked-article comment gap | Medium / Low | Proposed, awaiting owner approval |
| [0005 — Cookies, headers, cache and session hygiene](./0005-cookies-headers-cache-and-session-hygiene.md) | `Secure` cookie default, public cached responses setting CSRF cookies, HSTS/CSP hardening | Medium (configuration-dependent) / Low | Proposed, awaiting owner approval |
| [0006 — Host header and proxy trust](./0006-host-header-and-proxy-trust.md) | Canonical/OpenGraph/JSON-LD/sitemap poisoning through `Host` and `X-Forwarded-Proto` | Medium / Low | Proposed, awaiting owner approval |
| [0007 — API key and published-content governance](./0007-api-key-and-published-content-governance.md) | Post-publication edits by API keys, moderator block duration and moderation workflow risks | Medium design risk | Proposed, awaiting owner decision |
| [0008 — Secret handling and deployment hygiene](./0008-secret-handling-and-deployment-hygiene.md) | First-boot owner password printed to stdout; operational secret documentation and environment requirements | Medium / Low | Proposed, awaiting owner approval |
| [0009 — Data retention and privacy notice consistency](./0009-data-retention-and-privacy-notice-consistency.md) | Unbounded `chat_logs`, retained contact messages, expired sessions and chat UI wording | Low | Proposed, awaiting owner approval |

## Verified controls and clean checks

These were inspected and did not produce a vulnerability finding at this commit:

- SQL queries are parameterized; the only dynamic identifier/placeholder construction observed is internal and bounded (`slugUnico` table names are constants; question-ID placeholders are built from validated integer IDs).
- Server-rendered views consistently escape stored/reflected fields with `esc()`; JSON-LD escapes `<` before embedding; chat responses are rendered with DOM text nodes and validated allowlisted links; article Markdown limits protocols and escapes raw HTML.
- All state-changing HTML routes checked call CSRF validation or are protected by bearer API-key authentication; session CSRF tokens are compared in constant time.
- User password hashes use salted `scrypt`; API keys are random 192-bit values stored only as SHA-256 hashes, shown once, and revocation is checked on every request.
- Owner/moderation routes check login and role; API article reads/updates check assistant ownership; moderator role is re-read from the database on each API request; assistants cannot block/modify their own content.
- Static file names are restricted to a single safe path segment with an extension allowlist; category cover routes use a constrained slug regex; no path traversal was found.
- `npm audit --omit=dev` reported **0 vulnerabilities**; production dependencies are limited to pinned `ragmotor@0.4.0` and the lockfile is present.
- Secret grep across tracked files found no hardcoded API keys/passwords/tokens; no `.env` file is present or tracked; `.gitignore` excludes `data/*.sqlite`, `.env` and `.env.*`.
- Baseline test run during the audit: `npm test` → **193 tests, 193 pass, 0 fail**.
- Public HTML/JSON errors use clear Portuguese field-level messages; unexpected errors return generic messages while stack traces stay server-side.

## Proposal format

Each numbered proposal contains: context, evidence-backed findings, proposed correction, impact, risks and what not to do. Findings distinguish confirmed behavior from hardening recommendations.
