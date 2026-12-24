# AB-043 — Chat notice, base marker, daily ceiling, FAQ theme and home

## Origin

Owner decisions on December 24, 2026.

## Scope

1. **Chat notice:** short discreet line near the input: answers
   use artificial intelligence help; do not paste passwords, keys
   or personal data. Basic redaction before storing an unanswered
   question: remove what looks like password, key, email or phone.
2. **Base version marker:** the blog exposes a version marker for
   the FAQ base that changes whenever the base is updated, so
   AideHandle can check periodically, spaced out since the base
   is stable, and only pull when there is an update. Marker
   travels with `/faq.json` without breaking existing fields.
   Manual refresh lives on the AideHandle side, panel and API.
3. **Daily ceiling:** global daily limit on model-backed chat
   answers, generous, aimed at abuse. Direct base answers do not
   count. At the ceiling, chat keeps answering from the base and
   points to FAQ and Contact, with no backstage wording, and an
   internal alert is recorded. Limit configurable by environment
   so it can be tuned while watching usage.
4. **FAQ theme page:** remove excess texts, keep only the
   breadcrumb with a slightly larger font.
5. **Home:** an article shown in highlights does not repeat in
   recent publications.

## Tests

1. Full suite green, recording the total.
2. Regression: notice visible, redaction on stored questions,
   marker changes on base update, ceiling degrades gracefully,
   direct answers keep working, theme page breadcrumb only, no
   highlight repeated in recents.
3. Browser desktop and mobile: chat, FAQ theme page and home.

## Out of scope

- Do not publish to production or touch VPS, DNS, Caddy or
  Hostinger.

## Delivery

- Code and tests in `mabesi/aideblog`.
- Change record in
  `docs/changes/AB-043-aviso-marcador-teto-faq-home.md`.
