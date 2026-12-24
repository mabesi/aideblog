# AB-042 — FAQ page adjustments

## Origin

Owner review on December 24, 2026, after AB-039 went live: the
FAQ is good, but the page has too much text and repeated titles.

## Scope

1. "Perguntas frequentes" appears once, the smaller title. Remove
   the description text after it.
2. Categories section: remove the section title and descriptive
   texts. Small category cards with only icon, title, question
   count and description in a smaller font. Remove the themes.
   Cards stay small.
3. Most searched: only the title "ACESSO RÁPIDO", no other titles
   or descriptive texts.
4. "O que é o AideHandle?" is pinned first, always.

## Tests

1. Full suite green, recording the total.
2. Browser desktop and mobile: single title, small cards, quick
   access alone, pinned question first, search and sidebar still
   working.

## Out of scope

- Do not publish to production or touch VPS, DNS, Caddy or
  Hostinger.

## Delivery

- Code and tests in `mabesi/aideblog`.
- Change record in `docs/changes/AB-042-faq-ajustes-pagina.md`.
