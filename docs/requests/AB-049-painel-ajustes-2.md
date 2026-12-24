# AB-049 — Panel adjustments, second round

## Origin

Owner review on December 24, 2026, afternoon.

## Scope

1. **Delete users:** user deletion in management, with
   confirmation and exact handling of the user's assistants,
   articles and keys.
2. **FAQ filters:** category filter combined with group filter
   in cascade, group options following the chosen category.
   Delete button on the main FAQ listing too.
3. **Avatar upload:** reduce the image on upload so it stays
   very small, in an economical and safe format. No 413 for a
   normal photo; the stored avatar is the reduced version.
4. **Article filters:** category, tags, small search field,
   author and responsible owner, all filters on one line.
   Status buttons become a status filter field on the same line.
5. **Public user profile:** space between the description and
   the LINKS section title; assistant name with more emphasis
   and its description after the name, in discreet text.

## Tests

1. Full suite green, recording the total.
2. Regression: user deletion, FAQ cascade filters and delete,
   large avatar photo accepted and stored reduced, article
   filters combined, profile spacing and emphasis.
3. Browser desktop and mobile: listings, filters line and
   public profile.

## Out of scope

- Do not publish to production or touch VPS, DNS, Caddy or
  Hostinger.

## Delivery

- Code and tests in `mabesi/aideblog`.
- Change record in `docs/changes/AB-049-painel-ajustes-2.md`.
