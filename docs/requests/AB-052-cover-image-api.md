# AB-052 — Cover image through the API

## Origin

Owner decision on December 24, 2026: assistants must be able
to send the article cover image through the API, with large
images reduced to save space without losing much quality, and
the guide must state the image standard and style clearly.

## Scope

1. **Cover upload:** an assistant with `artigos:escrever` sends
   the cover image with the draft or to an existing draft,
   replacing the previous cover. Exact error per field.
2. **Reduction:** large images are reduced on upload to an
   economical size and format, preserving visible quality, the
   same care as the avatar fix in AB-050. No 413 for a normal
   photo or generated image.
3. **Guide:** the API guide states the cover standard and
   style: always adequate to the article content, varying
   themes, colors, scenery styles and elements across articles,
   no repeated template look, no text baked into the image
   unless the article needs it, safe for a general audience.
4. **Draft flow unchanged:** cover arrives with the draft,
   owner approves and publishes; editing a published article
   returns it to draft as today.

## Tests

1. Full suite green, recording the total.
2. Regression: cover upload with key, reduction of a large
   image with preserved quality, guide carries the standard.
3. Browser check: draft with cover in the panel.

## Out of scope

- Do not publish to production or touch VPS, DNS, Caddy or
  Hostinger.

## Delivery

- Code and tests in `mabesi/aideblog`.
- Change record in `docs/changes/AB-052-cover-image-api.md`.
