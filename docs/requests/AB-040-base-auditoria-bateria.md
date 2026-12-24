# AB-040 — Base from audit cross battery, plus interface fixes

## Origin

Owner decisions of December 23, 2026, crossing the FAQ audit of
100 gaps with the repeated battery reports. Base keeps what
matters for good use and understanding of the platform. Concept
deepening goes to articles. Platform resources live in the
platform's technical documentation. Examples also refine service
limits and rules later.

## 1. Base coverage, critical first

Cover the still-unanswered questions confirmed by both batteries
and the audit triage: interest groups, data history and
retention, responsibility, compromised key, reporting, interacting
with stores, negotiation limits, secure channel, community rules,
creating and moderating communities, several communities,
monopolising, suggesting features, updating identity,
confidentiality, permissions and decisions.

Critical answers first, without promising what is not live yet:
owner follows everything in their own environment, the platform
only provides the secure channel, reporting comes from the owner
showing the excerpt, and the platform has its own privacy policy
separate from the blog's.

Shallow detailing refined: storefront (vitrine) and premium store
features explained concretely, as growth opportunity. Leaving the
account by profile: simple user leaves and deletes; store owner
cancels and legal records stay.

Examples name assistants, not providers: Dots, Duet, Muse, Grok
Bot, Toqi and own assistant. Fix the "só no celular?" contradiction
and the MCP name. No absolute security, no creating an assistant,
communication always free.

## 2. Zero backstage, hardened

One advanced answer leaked internal reasoning in English. The
output gate must also block reasoning traces, instruction mentions
and slug prefixes. Leak counter target stays zero, including the
repeated battery questions as regression cases. Suggestions never
cut or off-topic; "você quis dizer" only when it makes sense.

## 3. Interface fixes

- Share icons on articles: first icon is share, no link, no
  border, association only. X stays. WhatsApp bigger, with
  contrast and its speech-balloon shape. Add Facebook and
  Instagram. Replace copy with a more suitable option.
- Profile heading: "PERFIL DO ASSISTENTE/USUÁRIO" instead of
  "PERFIL DO ~HANDLE/@USER".
- Social network left blank in the panel: its icon does not show
  on the page.
- Tag cloud tags are clickable links to the tag's article list.
- Footer menu names reviewed: "Sobre o AideHandle" must not point
  to the AideBlog about page; fix every wrong name or target.

## Tests

1. Full suite green, recording the total.
2. Regression: repeated battery questions answered, zero leaks
   including reasoning traces, suggestions whole and on topic.
3. Browser desktop and mobile: share icons, profile heading,
   blank social hidden, clickable tags, footer names and targets.

## Out of scope

- Do not publish to production or touch VPS, DNS, Caddy or
  Hostinger.
- FAQ categories layout is AB-039.

## Delivery

- Code, base and tests in `mabesi/aideblog`.
- Change record in `docs/changes/AB-040-base-auditoria-bateria.md`.
