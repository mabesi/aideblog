# 0005 — Cookies, headers, cache and session hygiene

**Status:** Proposed, not applied. Owner approval required before any code change (and separately before any edge/proxy change).  
**Severity:** Medium (configuration-dependent) for insecure cookie transmission; Low for cache/header hardening.  
**Theme:** Cookie `Secure` default, HSTS/CSP hardening, public cached responses setting CSRF cookies, API Markdown cache headers and expired-session cleanup.

## Context

The application sets `HttpOnly` and `SameSite=Lax` cookies, emits several security headers, and uses CSRF cookies for anonymous forms. Production TLS termination and reverse-proxy settings are outside this repository and were not inspected; the audit is limited to what the application code and configuration defaults enforce.

## Findings

### F1 — Session and CSRF cookies are only `Secure` when `COOKIE_SEGURO=1` is set (Medium, configuration-dependent)

- Cookie helper defaults: `httpOnly = true`, `sameSite = 'Lax'`, `seguro = false` (`src/lib/http.js:53-69`).
- Config defaults to `cookieSeguro: env.COOKIE_SEGURO === '1'` (`src/config.js:172`), and `SITE_URL` defaults to empty (`src/config.js:159`).
- Login sets the session cookie with `seguro: ctx.config.cookieSeguro` (`src/app.js:1105-1109`); logout clears with the same option (`src/app.js:1114-1120`); CSRF cookie also uses it (`src/lib/http.js:101`).
- Repository documentation does not provide a checked-in environment example or explicit production requirement list for `COOKIE_SEGURO`/`SITE_URL`; README only says env names are in code and change records (`README.md`).
- Local in-memory testing confirmed that with `COOKIE_SEGURO=1` the cookie includes `Secure`; without it the default config produces `cookieSeguro: false`.

**Impact:** If the production site is reachable over HTTP or behind a TLS terminator while the env var is missing, session/CSRF cookies can be sent without the `Secure` attribute, increasing exposure to network interception/downgrade. The app cannot tell whether production sets this variable; the owner must verify deployment configuration.

### F2 — Public cacheable responses set a CSRF cookie; cache semantics need tightening (Low)

- `montarCtx` calls `garantirCsrf` on every request without a session (`src/app.js:94-105`; `src/lib/http.js:96-104`). That function emits a `Set-Cookie` when the cookie is absent.
- Public responses such as `/faq.json` set `Cache-Control: public, max-age=300` and `ETag` (`src/app.js:666-690`); static files also use `public, max-age=300` (`src/app.js:1225-1244`); sitemap uses `public, max-age=300` (`src/lib/http.js:147-153`).
- A local in-memory request to `/faq.json` returned `Cache-Control: public, max-age=300` together with `Set-Cookie: aideblog_csrf=...`. Shared proxies/CDNs may cache or strip `Set-Cookie` unexpectedly; if cached, a single CSRF token may be distributed to multiple visitors and cache behavior becomes inconsistent. (CSRF remains additionally constrained by `SameSite=Lax`, so this is a cache-hardening issue rather than an immediate XSS/CSRF exploit.)
- The `/faq` route selects JSON or HTML using `formato`/`Accept` (`src/app.js:696-710`) without a `Vary: Accept` header on the JSON response; correct cache behavior depends on the edge honoring query/headers.
- API Markdown responses use `enviarTexto` (`src/lib/http.js:156-160`), which does not set `Cache-Control: no-store`, unlike `enviarJson`. The Markdown branch reads assistant-owned article content (`src/api.js` read path), so private draft Markdown should explicitly be non-cacheable.

### F3 — Session cleanup is defined but not scheduled; HSTS/CSP hardening (Low)

- `limparSessoesExpiradas` exists (`src/services/sessoes.js:38-40`) but is not called from startup or a timer; expired sessions are deleted only when that exact token is presented (`src/services/sessoes.js:24-27`). Dormant expired rows therefore accumulate.
- Security headers include `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` and a reasonably restrictive CSP (`src/lib/http.js:116-125`), but no `Strict-Transport-Security`. CSP uses `style-src 'self' 'unsafe-inline'` and a broad `img-src https:`, and does not set `object-src 'none'`. These are defense-in-depth improvements, not confirmed exploitable bugs.

## Proposed correction

1. Make `Secure` cookies automatic when the public site is HTTPS (or when a production flag is set), while keeping a documented local-development path over HTTP. Update an environment example/README with the production requirement.
2. Consider `__Host-` cookie prefixes after the `Secure` requirement is enforced (changing cookie names logs users out once and needs owner approval).
3. Do not mint a CSRF cookie on stateless/public endpoints (static assets, `/faq.json`, sitemap/robots, cover SVGs, API JSON/text). Issue it only on contexts that render forms or need CSRF state; or use a session/server-side token for anonymous forms with documented behavior.
4. Add explicit cache headers:
   - `Cache-Control: no-store` on API Markdown/private/draft responses.
   - `Vary: Accept` for `/faq` when content negotiation returns different representations, or require a distinct URL for JSON.
   - Ensure public cached responses never include user-specific cookies.
5. Schedule cleanup of expired sessions on startup and periodically (or invoke existing cleanup safely).
6. Add HSTS at the correctly configured HTTPS edge after owner approval; add `object-src 'none'` and consider narrower image sources/nonces in CSP. Do not enable HSTS until every expected subdomain/protocol path has been verified.
7. Add tests asserting cookie attributes for HTTPS production config, absence of CSRF cookies on static/JSON endpoints, cache headers on Markdown/API responses, and cleanup behavior.

## Impact

- Reduces session-token exposure over accidental HTTP.
- Makes public caching correct and avoids distributing/sharing per-visitor CSRF cookies.
- Prevents private Markdown responses from being cached and reduces stale session clutter.
- Improves defense-in-depth headers without changing core behavior.

## Risks

- Forcing `Secure` on plain HTTP development breaks local login unless configurable; document the dev setting.
- Renaming cookies to `__Host-*` logs out active sessions and may break scripts/tests; coordinate migration.
- HSTS is hard to undo quickly once browsers cache it; deploy only after HTTPS is fully verified.
- Cache header changes may alter CDN behavior and `/faq` content negotiation; test HTML/JSON at the edge only after owner approval.
- Cookie/CSRF changes touch authentication UX; run the full test suite and browser checks.

## What not to do

- Do not remove `HttpOnly` or `SameSite` protections to work around local HTTP issues.
- Do not deploy HSTS or change Caddy/VPS/DNS settings from this proposal without explicit owner approval and deployment checks.
- Do not mark HTML forms `public` cacheable or cache pages containing CSRF tokens.
- Do not set `Secure` blindly in a way that breaks documented HTTP development without a clear configuration path.
