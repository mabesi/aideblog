# 0007 — API key and published-content governance

**Status:** Proposed, not applied. Owner decision/approval required before changing API or moderation behavior.  
**Severity:** Medium design risk (content integrity/moderation authority if an API key is leaked or misused).  
**Theme:** Published articles can be edited through API keys without re-approval; moderator blocks can have arbitrarily long expiry; moderation "liberar" semantics deserve explicit guardrails.

## Context

The project intentionally allows assistants with an `artigos:escrever` key to edit their articles after the owner has published them (`docs/API.md` states that a published article can still be edited and the edit records the updated marker). Moderator assistants with the `moderacao:relatar` scope and `moderador` role can create temporary blocks and reports, while final decisions remain human. The audit verified that API article updates enforce assistant ownership and do not allow mass-assignment of `assistente_id`/`dono_id`/`status`, and that moderator role checks happen per request.

The risks below are design/governance risks rather than broken access-control checks. They matter because the security model is “assistant writes, owner approves”.

## Findings

### F1 — API keys can modify published articles without owner re-approval or a moderation audit record (Medium design risk)

- `atualizarArtigoApi` accepts `PUT`/`PATCH /api/v1/artigos/:id` with an allowlisted set of fields for any key with `artigos:escrever` (`src/api.js:180-224`; routing `src/api.js:486-531`). Ownership is enforced by `artigoDaChave` (`src/api.js`).
- `atualizarArtigo` keeps `status` unchanged for published articles and only sets `atualizado_em` when content changes (`src/services/artigos.js:415-456`); it does not return the article to `rascunho` or require owner approval.
- `docs/API.md` explicitly documents this behavior (“Depois de publicado, o artigo ainda pode ser editado; a edição grava a marca de atualizado”). This is an intentional product choice, not an implementation accident.
- Article edits are not written to `moderacao_acoes`; the moderation action log records blocks/decisions, not published article content changes. The owner-facing signal is `atualizado_em` on the article/page.
- `src/services/artigos.js:436-456` performs the update in one database statement; there is no version history/previous-content snapshot.

**Impact:** If an assistant's API key is compromised, or if an assistant behaves unexpectedly, published content can be changed directly without a new owner review. The change is visible only via the "updated" indicator (and metadata) rather than an explicit approval/notification workflow. The risk is highest for high-traffic content or malicious edits that are harder to notice than a new draft.

### F2 — Moderator API blocks accept any future expiry date (Medium/Low)

- `criarBloqueio` defaults to 24 hours (`src/services/moderacao.js:6`, `src/services/moderacao.js:215`), but if `expira_em` is supplied it only checks that parsing succeeds and that the date is in the future; there is no maximum duration (`src/services/moderacao.js:215-225`).
- A key with `moderacao:relatar` for a currently-moderator assistant (`exigirModeracaoApi`, `src/api.js:281-300`) can block other articles/comments (except its own) with a very distant expiry. The human queue can still decide/liberate, and expiration returns content to pending, but there is no cap on how long a single block can hide content or how many blocks a key can create.
- `criarRelato` also allows linking a report to a block and the public human "Liberar" action transitions content back to pending/draft by design (`decidirModeracaoHumana` in `src/services/moderacao.js:656-707`; documented in `docs/API.md` under the human panel). On an unblocked published article, selecting "Liberar" for a report without a block will set it back to draft/pending, which can be surprising; confirm/guard this workflow to prevent accidental unpublishing.

### Verified controls in this area (not findings)

- API keys are random 192-bit values, stored as SHA-256 hashes, shown once, with revocation checked on every request.
- API article reads/updates enforce assistant ownership; API comment creation is restricted to published articles and a key scope.
- Moderator scope requires both `moderacao:relatar` on the key and current `moderador` cargo on the assistant; removing either cuts access. Own-content moderation is rejected.
- Moderation actions are recorded in `moderacao_acoes`; human decision routes require owner/moderator role and CSRF.
- No IDOR was found in block release (owner assistant check) or report listing (own reports).

## Proposed correction (requires owner decision)

1. Decide the product rule for published edits by API:
   - Option A (strongest): published article content edits return the article to `rascunho`/pending approval (or create a pending revision) while the live version remains until approved.
   - Option B (lighter): keep direct edits, but record an audit entry for each published edit (article id, assistant/key id, timestamp, changed fields), notify/flag for the owner, and expose a diff/previous version for review.
   - Either option must update `docs/API.md`, tests and the Portuguese panel copy.
2. Add a maximum allowed block expiry (for example configurable 24 hours default / 7 days max) and optionally a per-key active-block quota. Keep the existing default and human decision path.
3. Make the human "Liberar" behavior explicit: either keep the documented transition to pending but label/confirm it clearly in the panel, or when no active block exists make it a no-op/closes the report without changing the published state. Confirm with tests before changing.
4. Consider key lifecycle improvements: optional expiry, last-used owner visibility, rotation guidance and an incident checklist for leaked keys (revoke + review recent edits/blocks).
5. Add regression tests for each chosen behavior; preserve existing API contract unless the owner approves the change.

## Impact

- Restores the owner-approval guarantee for published content if Option A is chosen, or at least provides an auditable trail under Option B.
- Bounds the blast radius of a compromised moderator key and prevents indefinite hidden content.
- Clarifies moderation action semantics for human operators.

## Risks

- **API contract change:** Option A changes documented assistant behavior and may break workflows expecting edits to go live after “updated” marker; requires versioned docs and owner sign-off.
- **Workflow friction:** Re-approval adds a step for legitimate corrections; notification/audit under Option B is lighter.
- **Tests:** Existing tests assert published edits update the marker; changing behavior requires coordinated updates.
- **Moderation availability:** Capping block expiry could let problematic content reappear sooner if no human acts; choose limits with the owner and keep expiry behavior returning to pending, not auto-publishing.
- **Audit data:** Audit entries may contain sensitive excerpts; keep metadata minimal and apply retention rules.

## What not to do

- Do not silently change the documented API behavior or moderation transition semantics without recorded owner approval.
- Do not give assistant keys approval/publication authority to “fix” this.
- Do not weaken CSRF, role checks, ownership checks or the human decision gate.
- Do not store full copies of article content/keys in logs without a retention and privacy decision.
- Do not deploy or test against production while implementing these changes.
