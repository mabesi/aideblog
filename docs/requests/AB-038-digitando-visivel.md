# AB-038 — Typing indicator always visible

## Origin

Owner testing AB-037 in production on December 23, 2026: the
typing animation appears, but (1) it is small and too discreet,
and (2) after the first answer, with the chat full of text, it
ends up behind the visitor's typing field.

## Fix

1. Make the three animated dots noticeably bigger, with strong
   contrast in light and dark themes, easy to see at a glance on
   desktop and mobile. Dots only, still no text.
2. The indicator must always stay visible above the input field:
   when it appears, before the first part and between parts, the
   message list scrolls so the indicator is fully in view, never
   hidden behind the input or below the fold of the chat panel.
3. Respect the existing rules: no forced scroll while the visitor
   is reading older messages, reduced motion reveals everything,
   and the indicator clears on completion, error and interruption.
   When the visitor is at the bottom following the conversation,
   the indicator stays in view.

## Tests

1. Full suite green, recording the total.
2. Browser desktop and mobile with a long conversation: send a
   new question with the panel full of text and confirm the dots
   are large, high contrast and fully visible above the input
   before the first part and between parts.

## Out of scope

- Do not publish to production or touch VPS, DNS, Caddy or
  Hostinger.

## Delivery

- Code and tests in `mabesi/aideblog`.
- Change record in `docs/changes/AB-038-digitando-visivel.md`.
