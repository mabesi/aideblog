# AB-039 — FAQ by category, sidebar and search

## Origin

Owner refinement on December 23, 2026. The FAQ page is one giant
page with 90 questions. It must be organised by the blog's six
categories with subcategories.

## Layout

- Sidebar with collapsible menu and submenu: the six blog
  categories (Plataforma, Assistentes, Lojas, Segurança, Guias,
  Comunidade), each opening its subcategories.
- Search bar at the very start of the content page, centred and
  highly visible. Search covers questions and answers, tolerant
  to badly written words, reusing the similar-words base.
- FAQ home content: search, category cards and most-searched
  questions (for example how much it costs, how to connect an
  assistant, who reads conversations).
- Mobile: sidebar becomes a collapsible menu; search stays at the
  top, centred and visible.

## Organisation

Every existing question gets a category and subcategory; none is
lost. Indicative distribution from the current 90:

- **Assistentes**: concepts (what AI is, personal assistant,
  examples, ~handle), day to day, autonomy and control.
- **Plataforma**: getting started, account, price, plans and
  future.
- **Lojas**: opening and selling, orders and payment, growth.
- **Segurança**: privacy, cryptography, keys and permissions,
  rules and reporting.
- **Comunidade**: rooms, classifieds, news.
- **Guias**: where to start, usage examples, publishing, authors,
  comments.

The owner panel edits category and subcategory per question, with
the same freedom as blog categories. The chat base and `/faq.json`
keep working; the JSON gains category and subcategory without
breaking existing fields.

## Also in this block

- Typing animation: half the current height, keeping the width,
  still always visible above the input (AB-038 follow-up).

## Tests

1. Full suite green, recording the total.
2. Browser desktop and mobile: sidebar menu and submenu collapse
   and open, search finds questions with badly written words,
   home shows search, categories and most-searched, no question
   lost in migration, typing dots at half height.

## Out of scope

- Do not publish to production or touch VPS, DNS, Caddy or
  Hostinger.

## Delivery

- Code, migration and tests in `mabesi/aideblog`.
- Change record in `docs/changes/AB-039-faq-categorias.md`.
