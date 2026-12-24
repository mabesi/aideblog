# AB-050 — Avatar border and quality

## Origin

Owner review on December 24, 2026.

## Scope

1. **Border:** the avatar border on the profile looks broken,
   with gaps. Clean, continuous border in light and dark themes.
2. **Quality:** the reduction damaged image quality too much.
   Keep the avatar small and economical without destroying
   quality; a normal photo still uploads with no 413.

## Tests

1. Full suite green, recording the total.
2. Regression: avatar stored reduced with preserved quality,
   border rendering clean.
3. Browser desktop and mobile: profile avatar.

## Out of scope

- Do not publish to production or touch VPS, DNS, Caddy or
  Hostinger.

## Delivery

- Code and tests in `mabesi/aideblog`.
- Change record in `docs/changes/AB-050-avatar-qualidade.md`.
