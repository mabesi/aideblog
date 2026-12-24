# 0009 — Data retention and privacy notice consistency

**Status:** Proposed, not applied. Owner approval required before any data deletion/retention or public-copy change.  
**Severity:** Low (privacy/retention hygiene and transparency).  
**Theme:** Unbounded `chat_logs`, retained contact messages, expired sessions, and chat UI wording that does not mention stored fallback questions.

## Context

The application stores minimal operational and user data in SQLite: accounts, comments, contact messages, chat usage logs, fallback questions, sessions, API keys and moderation history. The privacy policy explains most categories and already notes the fallback-question exception. This proposal records retention gaps and one inconsistency between the visible chat hint and actual storage.

## Findings

### F1 — `chat_logs` grows without a retention/deletion path (Low)

- `chat_logs` schema: `id`, `visitante_hash`, `criado_em`, `resultado`, `trechos_usados`, `duracao_ms` (`src/db/schema.js:210-217`).
- `registrarLog` inserts rows (`src/services/chat.js:1107-1118`); rate limiting reads them (`src/services/chat.js:1124-1149`). No `DELETE FROM chat_logs` exists in `src/`.
- `visitante_hash` is a SHA-256 of the chat CSRF token (`src/app.js:783`), not raw IP, and the app does not store question/answer text there. However it is still a persistent pseudonymous identifier tied to timestamps/usage patterns, and the table grows forever.

### F2 — Contact messages are stored indefinitely (Low)

- `mensagens_contato` stores `nome`, `email`, `assunto`, `mensagem`, `criado_em` (`src/db/schema.js:122-129`) on every valid `/contato` form submission (`src/app.js:1060-1062`).
- No code in `src/` lists, exports, archives or deletes contact messages, and there is no retention parameter for them. The privacy policy says the data is used only to respond to the request (`src/views/paginas.js` section “Contato”), but an indefinite storage period should be an explicit policy/operational decision.

### F3 — Expired sessions are not proactively cleaned (Low)

- `limparSessoesExpiradas` is defined (`src/services/sessoes.js:38-40`) but never called from startup, timers or request paths. `obterSessao` deletes an expired row only when that token is presented (`src/services/sessoes.js:24-27`), so dormant expired session rows accumulate.

### F4 — Chat UI hint overstates “we do not store message text” (Low)

- The chat panel hint says “Respostas geradas por IA; não guardamos o texto das mensagens.” (`src/views/layout.js:200`).
- In fact, when the assistant has no base answer, the question text is recorded by `registrarPerguntaSemRespostaChat` (`src/services/chat.js:1554-1560`) for review, with a configured retention period (`src/services/perguntasSemResposta.js:48-62`, default 90 days via `CHAT_RETENCAO_PERGUNTAS_DIAS`). The privacy policy explains this exception in the next paragraph (`src/views/paginas.js:505-506`), so the detailed policy is mostly accurate, but the prominent chat hint is incomplete/misleading.

### Verified retention behavior

- Fallback questions do have implemented cleanup on record/list/review with `retencaoDias` (`src/services/perguntasSemResposta.js:48-78`), and reviewed/expired rows are removed.
- Chat `contexto` (history and topic summary) is stored in browser `localStorage` and explicitly described as not persisted on the server; the server uses it only for the current request.
- Rate-limit logs intentionally do not store question/answer text, IP or API keys.

## Proposed correction

1. Define and document a retention schedule with the owner:
   - `chat_logs`: retain only what is needed for rate limiting/abuse investigation (for example a short window such as days, plus aggregated metrics if wanted), then delete on a schedule/on startup. Ensure deletion does not break `contarUsoNaJanela`/`calcularEsperaSegundos`.
   - `mensagens_contato`: define how long messages are kept after response, an access process and deletion/expiry task (or explicitly state the lawful retention period in the privacy policy).
   - Session rows: call `limparSessoesExpiradas` on startup and on a periodic timer; keep current lazy deletion as backup.
2. Update the chat UI hint to accurately mention that unanswered questions may be stored without visitor identity for a limited period for service review, or link to the privacy section; keep the text natural Portuguese and avoid internal/backstage terms per project convention.
3. Align the privacy policy wording with the implemented retention values (and expose explanatory text in panel/admin where the owner manages fallback questions).
4. Add tests for cleanup idempotence, retention cutoffs, and that rate-limit behavior still works after old logs are deleted; update UI/browser tests for any copy change.

## Impact

- Limits long-term accumulation of pseudonymous usage logs and contact PII.
- Removes dormant session clutter and aligns visible wording with actual data handling.
- Reduces privacy-policy inconsistency risk for users.

## Risks

- **Deleting data too early** can undermine abuse investigation or a pending contact response; decide retention and backup/export requirements with the owner first.
- **Rate-limit correctness:** pruning `chat_logs` must preserve an adequate window for the active limit calculation; do not delete rows needed by the current window.
- **Privacy policy/legal:** retention changes and public copy must reflect the owner's legal/privacy obligations; this is a proposal, not legal advice.
- **Copy changes:** public UI text changes should follow project wording rules and require regression tests.
- **No silent deletion:** do not run cleanup against production data without a documented owner-approved plan.

## What not to do

- Do not store raw IP addresses or additional personal data merely to implement retention/limits.
- Do not expand logging of chat question/answer text or contact data.
- Do not silently delete existing production rows/backups; coordinate any migration/cleanup with owner approval.
- Do not present this as a confirmed breach or apply fixes automatically; these are retention/transparency improvements.
