# AB-036 — Adopt ragmotor 0.4.0 in the chat

## Decision

Approved by the owner on December 23, 2026: adopt ragmotor **0.4.0**
(published on npm the same day) in the AideBlog chat before rerunning
the tester battery.

## What 0.4.0 brings (RM-008)

- Clean output gate: no internal identifiers, slugs, base/provider
  mentions or empty placeholders reach the visitor.
- Coherent composition: same topic across parts, single closing, no
  contradictory stitching.
- Weak evidence becomes a clarifying question or the welcoming
  no-answer, never a wrong-topic answer.
- Quota/provider limits never exposed as answer content.
- No absolute promises created by composition.
- Answer level follows question level.

## Rules

1. Update the ragmotor dependency to **0.4.0** exactly, lockfile
   included. Remove workarounds in the blog that 0.4.0 makes
   unnecessary, without changing approved behaviour: AB-034 tone,
   AB-035 complement/dialogue and 4-second rhythm stay as they are.
2. Keep provider rotation, groups and limits configuration unchanged.
3. Full test suite green, recording the total.
4. Local battery before delivery: price, opening a store (complement
   and dialogue question), revoking a token, encryption, malicious
   instruction, "what is this", minimum age, plus the leak cases from
   the December 23 battery. No identifier or slug in any answer.

## Out of scope

- Do not publish to production or touch VPS, DNS, Caddy or Hostinger.
  Publishing is a separate owner-approved step, after which the
  tester battery reruns.

## Delivery

- Code, lockfile and tests in `mabesi/aideblog`.
- Change record in `docs/changes/AB-036-ragmotor-0-4-0.md`.
