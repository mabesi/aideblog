# 0006 — Host header and proxy trust

**Status:** Proposed, not applied. Owner approval required before any code or deployment change.  
**Severity:** Medium/Low (canonical/SEO/cache poisoning and link/origin trust manipulation).  
**Theme:** Absolute URLs are derived from the untrusted `Host` header and `X-Forwarded-Proto` when `SITE_URL` is unset.

## Context

The blog generates absolute URLs for canonical links, Open Graph/Twitter metadata, JSON-LD, sitemap.xml, sharing links, article cover URLs and the chat origin allowlist. `config.siteUrl` is populated from `SITE_URL` but defaults to an empty string. When it is empty, the application constructs the base URL directly from request headers.

## Findings

### F1 — Host header poisons generated absolute URLs when `SITE_URL` is unset (Medium/Low)

- `carregarConfig` sets `siteUrl` from `SITE_URL` with an empty default (`src/config.js:157-172`).
- `urlBase` falls back to `req.headers['x-forwarded-proto']` (first comma-separated value) and `req.headers.host`, defaulting to `http` (`src/lib/http.js:177-182`). `urlAbsoluta` prefixes that value for non-absolute paths (`src/lib/http.js:184-187`).
- Generated pages use `urlAbsoluta` for canonical/OG/Twitter/JSON-LD and metadata (`src/views/layout.js:137-148`; `src/app.js` article/route handlers); `sitemap.xml` uses the same base through `gerarSitemapXml` (`src/seo.js:192-232`). Chat request origin also comes from `urlAbsoluta(...)` (`src/app.js:790`), which feeds the trusted-host allowlist in `src/lib/linksChat.js`.
- Local raw-HTTP verification (in-memory app started without `SITE_URL`) sent `Host: evil.example` and `X-Forwarded-Proto: https`. The response contained canonical/OG URLs for `https://evil.example/`, and `/sitemap.xml` contained `https://evil.example/` URLs.

**Impact:** Requests with attacker-controlled `Host`/`X-Forwarded-Proto` can poison canonical metadata, social previews, structured data, sitemap content and chat origin trust. If a reverse proxy or CDN caches by path without keying on Host, or if crawlers are steered to the attacker host, this becomes cache/SEO poisoning. Even without caching, it allows mixing attacker origins into generated links and metadata. It does not by itself execute script because generated HTML is escaped; the risk is integrity, phishing/redirect-adjacent behavior and cache poisoning.

## Proposed correction

1. Require/validate `SITE_URL` for production and derive all absolute URLs from that configured value. Treat a missing `SITE_URL` in production as a startup/configuration error rather than silently trusting request headers.
2. If dynamic host resolution is needed for development or multi-host setups:
   - Ignore `Host` for canonical/metadata generation unless it matches an explicit allowlist.
   - Only trust `X-Forwarded-Proto`/`X-Forwarded-Host` when the request comes from a configured trusted proxy, and validate the resulting scheme/host against a configured allowlist.
   - Prefer using `SITE_URL` for `origemAtual` and chat link allowlisting.
3. Add tests with spoofed `Host` and `X-Forwarded-Proto` asserting canonical/OG/JSON-LD/sitemap stay on the configured site origin; test development behavior separately.
4. Document required production environment variables (see also proposal 0008). Do not alter Caddy/VPS/DNS/Hostinger from this proposal.

## Impact

- Stops attacker-controlled hosts from entering canonical URLs, social metadata, JSON-LD, sitemap and chat host trust.
- Makes deployment behavior deterministic and cache-safe.

## Risks

- Requiring `SITE_URL` may break a deployment that currently relies on automatic detection; the owner must set it before enabling the strict mode.
- Multi-domain deployments need an explicit allowlist; a single required origin is not enough if the blog is intentionally served from several hostnames.
- Trusted proxy configuration differs between Caddy/other proxies; verify actual forwarded headers before relying on them.
- Erroring at startup on missing config could interrupt service if rolled out without environment updates.

## What not to do

- Do not trust `X-Forwarded-Host`, arbitrary `Host` values or arbitrary `X-Forwarded-Proto` chains.
- Do not use request-derived origins for redirects, password links, cache keys or security allowlists without an allowlist.
- Do not implement this by editing production proxy configuration without a separate recorded owner approval.
