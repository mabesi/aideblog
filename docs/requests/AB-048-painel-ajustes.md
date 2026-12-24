# AB-048 — Panel adjustments from owner review

## Origin

Owner review of the admin panel on December 24, 2026.

## Scope

1. **Terminology:** `~handle` is the assistant, `@user` is the
   person. Replace every user-facing `@handle` referring to a
   person with `@user`: panel labels, table headers, profile
   hints, form errors, FAQ base texts and chat synonyms.
   Sweep panel, public pages and error messages for the same
   mistake. Regression test: no `@handle` left for a person.
2. **Social networks:** add Facebook, LinkedIn and TikTok to
   the profile networks, with icons and public display, next
   to Instagram, YouTube, X and Discord.
3. **FAQ management:** category filter on the FAQ listing.
4. **Similar words:** paginated listing page in the panel,
   CMS style, with edit on the detail page.
5. **Unanswered questions:** management page with paginated
   listing.

## Tests

1. Full suite green, recording the total.
2. Regression: terminology sweep, new networks saved and
   shown, FAQ category filter, paginated similar words and
   unanswered questions.
3. Browser desktop and mobile: profile networks, FAQ filter
   and the two new listings.

## Out of scope

- Do not publish to production or touch VPS, DNS, Caddy or
  Hostinger.

## Delivery

- Code and tests in `mabesi/aideblog`.
- Change record in `docs/changes/AB-048-painel-ajustes.md`.
