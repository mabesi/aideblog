# AB-041 — Security fixes from audit proposals 0001, 0003, 0005, 0008

## Origin

Owner approval on December 23, 2026, after the security audit in
`docs/proposals/` (0001 to 0009). This block implements only
proposals 0001, 0003, 0005 and 0008. The rest stay proposed.

## Scope

1. **0001 — Login abuse:** rate limit and progressive delay on
   login attempts, password length limits, no timing leak between
   unknown user and wrong password, scrypt cost bounded so login
   cannot exhaust CPU.
2. **0003 — Chat limit:** visitor limit no longer keyed only to a
   recyclable CSRF cookie; combine stable signals, check the limit
   before expensive work, keep logs bounded. Direct base answers
   keep working when the model limit is hit, with no backstage
   wording.
3. **0005 — Cookies and headers:** `Secure` cookie by default in
   production, cached public responses do not set CSRF cookies,
   HSTS and CSP hardening without breaking the chat, images or
   share icons.
4. **0008 — Secrets:** first-boot owner password never printed to
   stdout; document required environment variables without values;
   deployment hygiene notes in the repo.

## Tests

1. Full suite green, recording the total.
2. Regression: login lockout behaviour, chat limit survives cookie
   rotation, secure cookie flags, no password in logs.
3. Browser desktop and mobile: login, chat, articles and share
   icons still work with the new headers.

## Out of scope

- Proposals 0002, 0004, 0006, 0007 and 0009 stay proposed.
- Do not publish to production or touch VPS, DNS, Caddy or
  Hostinger.

## Delivery

- Code and tests in `mabesi/aideblog`.
- Change record in `docs/changes/AB-041-seguranca-propostas.md`,
  marking proposals 0001, 0003, 0005 and 0008 as implemented.
