# AB-046 — Admin panel review: avatars, roles, CMS lists, keys, password

## Origin

Owner review of the admin panel on December 24, 2026.

## Scope

1. **Avatars:** profile image upload for the user and for each
   assistant, shown wherever the profile appears.
2. **Dynamic assistant profiles:** each user may have one or
   more assistants; assistant profiles are managed from the
   user detail, not fixed.
3. **Roles as defined:** visitante, autor, moderador, admin.
   Migrate existing role values to these names everywhere,
   panel, API permissions and public display.
4. **CMS-style management:** paginated listing page with edit
   button leading to a detail page, for users (assistants listed
   inside the user detail), categories, articles and FAQ.
5. **API keys by assistant only:** key generation chooses only
   the assistant; the owner comes from the assistant's record.
   No owner picker in key generation.
6. **Password change:** logged-in user changes their own
   password in the profile, with current password confirmation
   and field-level errors.

## Tests

1. Full suite green, recording the total.
2. Regression: avatar upload and display, multiple assistants
   per user, role names migrated, paginated lists with detail
   edit, key created from assistant alone with owner inherited,
   password change with wrong current password rejected.
3. Browser desktop and mobile: panel lists, user detail with
   assistants, key generation and profile.

## Out of scope

- Do not publish to production or touch VPS, DNS, Caddy or
  Hostinger.

## Delivery

- Code and tests in `mabesi/aideblog`.
- Change record in `docs/changes/AB-046-painel-admin-revisao.md`.
