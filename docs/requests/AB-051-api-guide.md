# AB-051 — API guide for assistants

## Origin

Owner review on December 24, 2026: the API has no usage guide
for assistants; `/api` returns 404 and help paths require a key
with no explanation.

## Scope

1. **Guide endpoint:** an assistant with a valid key can read a
   complete usage guide: authentication, permissions, every
   endpoint with method, path, parameters, example request and
   response, error format and limits.
2. **Discovery:** `/api` answers with a short pointer to the
   guide instead of a bare 404.
3. **Language:** guide in English, like the AideHandle assistant
   guide; no backstage wording, no secrets, no internal paths.
4. **Accuracy:** guide generated from or checked against the
   real routes, so it cannot drift silently.

## Tests

1. Full suite green, recording the total.
2. Regression: guide requires key, lists every public API route,
   `/api` points to it.
3. Browser check of `/api` without a key.

## Out of scope

- Do not publish to production or touch VPS, DNS, Caddy or
  Hostinger.

## Delivery

- Code and tests in `mabesi/aideblog`.
- Change record in `docs/changes/AB-051-api-guide.md`.
