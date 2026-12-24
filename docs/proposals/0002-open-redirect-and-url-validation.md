# 0002 — Open redirect and URL validation

**Status:** Proposed, not applied. Owner approval required before any code change.  
**Severity:** Medium for the login open redirect; Low/Medium for content URL validation bypass.  
**Theme:** Unsafe local-path validation in the login redirect and incomplete URL checks for Markdown links, images and cover URLs.

## Context

The application redirects users after login using a `proximo` parameter, and renders links/images from assistant-authored Markdown plus article/category cover URLs. Both paths rely on hand-written string checks instead of a URL parser and do not reject backslashes, which browsers normalize as path separators for special schemes.

## Findings

### F1 — Login open redirect through backslash path (Medium)

- `caminhoSeguroLocal` only requires a leading `/` and rejects a leading `//` (`src/lib/http.js:189-192`):
  ```js
  if (!texto.startsWith('/') || texto.startsWith('//')) return null;
  return texto;
  ```
- `rotaEntrarGet` reads `?proximo=` and `rotaEntrarPost` reads the hidden `proximo` field, validates it with that helper, then redirects with `Location: proximo` (`src/app.js:1072`, `src/app.js:1087`, `src/app.js:1111`).
- Local verification during the audit: a `POST /entrar` with `proximo=/\evil.com` and valid CSRF returned `303` with `Location: /\evil.com`. The WHATWG URL parser resolves `/\evil.com` relative to `https://blog.example/` as `https://evil.com/`.
- The login form is reached through `/entrar?proximo=...`; an unauthenticated victim who follows a crafted login link and signs in is redirected to the attacker domain after authentication.

**Impact:** Phishing and credential-flow confusion: after a genuine login on the real site, the user lands on an attacker-controlled destination. This can be used to ask for credentials again or deliver a fake panel. It is not script execution by itself, but it is a real redirect bug.

### F2 — Backslash URL bypass in Markdown and cover URLs (Low/Medium)

- `urlPermitida` accepts any string starting with `/` except `//` (`src/lib/markdown.js:11-19`). It also treats links as external only when they start with `http://` or `https://` (`src/lib/markdown.js:46-49`).
- Markdown input `[x](/\evil.com)` renders as `<a href="/\evil.com">x</a>` with no `target="_blank"` and no `rel="noopener noreferrer"` because the `externo` test fails. Markdown input `![x](/\evil.com/a.png)` renders as an image pointing at `/\evil.com/a.png`.
- Article cover validation (`src/services/artigos.js:269-273`) and category cover validation (`src/services/categorias.js:79-81`) use the same `/^\/[^\s]*$/` style pattern, so `/\evil.com/cover.png` is accepted as a local path even though browsers may resolve it as an external host.
- Local rendering check confirmed the Markdown outputs above. JavaScript URLs such as `javascript:` were rejected/treated as text, so this is not an XSS finding; it is a destination/tracking allowlist bypass.

**Impact:** Assistant-authored content can produce outbound navigation or image requests to a host the local-path allowlist intended to exclude, without the external-link `target`/`rel` protections. Article/category covers can load external assets through the same pattern. The impact is bounded because content is owner-approved and scripts are not introduced, but it weakens the documented URL rules and CSP expectations.

## Proposed correction

1. Replace string-prefix checks with a single URL-validation helper based on the WHATWG `URL` parser:
   - For local paths, reject backslashes, control characters, protocol-relative forms (`//`), encoded slash/backslash ambiguity and anything whose parsed origin differs from the site origin.
   - Keep only the intended internal-path subset (for example `/` followed by safe path characters, then query/fragment as needed).
   - For external links/images, parse with `URL` and allow only the intended protocols (`http:`/`https:`; `mailto:` only for links if still desired). Reject credentials in URLs where not required.
   - For covers, accept only a valid http(s) URL or a strictly validated same-origin path.
2. Use the helper for `proximo` redirects and reject invalid values rather than falling back to a risky string.
3. In Markdown rendering, decide external vs internal from the parsed URL origin and add `target="_blank" rel="noopener noreferrer"` to any non-same-origin link.
4. Add focused regression tests for `/\evil.com`, `//evil.com`, `%5c`, double-encoded variants, `javascript:`, `data:`, `mailto:`, normal internal paths, external https links and images. Keep the existing Markdown security tests green.
5. If existing approved content contains such URLs, notify the owner and decide whether to normalize or reject it; do not silently rewrite stored content.

## Impact

- Closes the login open redirect and makes `proximo` safe for all future redirect callers.
- Makes content and cover URL behavior match the actual browser URL parser.
- Existing legitimate local paths and normal https links continue to work.

## Risks

- **Overly strict validation** could reject legitimate internal paths with query strings/fragments or existing content. Test all current routes and forms first.
- **Content migration:** previously accepted backslash URLs in existing articles/covers may stop rendering as links/images; the owner should review affected rows.
- **Redirect UX:** invalid `proximo` values should simply fall back to `/painel`; verify that error/success paths keep the Portuguese interface.
- **Dependency-free implementation:** no new package is needed; a standard URL parser is sufficient.

## What not to do

- Do not only add another `startsWith('//')` check; backslashes and encoded forms will still bypass it.
- Do not accept arbitrary absolute URLs in redirect parameters or use user input directly in `Location`.
- Do not allow `javascript:`/`data:` URLs in links or images.
- Do not modify content rows or publish changes without owner approval.
- Do not touch production, VPS, DNS, Caddy or Hostinger as part of this correction.
