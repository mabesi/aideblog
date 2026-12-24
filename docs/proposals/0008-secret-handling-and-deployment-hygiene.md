# 0008 — Secret handling and deployment hygiene

**Status:** Proposed, not applied. Owner approval required before any code or deployment change.  
**Severity:** Medium for the first-boot password printed to stdout; Low for environment documentation/operational hygiene.  
**Theme:** Generated owner credentials written to logs, secret-output scripts, missing production environment checklist, and verification of secret/dependency hygiene.

## Context

The application starts with `node src/server.js`; on first run with an empty database it seeds categories, articles, users and assistants. The owner account password is generated when no explicit password is supplied. Model provider keys come from environment variables. The audit checked tracked files, `.gitignore`, package metadata and startup/runtime logging.

## Findings

### F1 — Generated owner password is printed to stdout on first boot (Medium)

- When seeding users, if the owner row has no supplied password, a random password is generated and stored in `info.senhaDonoGerada` (`src/db/seed.js:388-395`). The hashed password is stored in the database; only the plaintext value in `info` is exposed by the startup log.
- `src/server.js:12-17` prints the owner email and plaintext password to stdout:
  ```js
  console.log('Banco criado com a conta do dono:');
  console.log(`  e-mail: ${db.infoSeed.emailDono}`);
  console.log(`  senha:  ${db.infoSeed.senhaDonoGerada}`);
  ```
- Process managers, container logs, journald, CI logs, terminal scrollback or centralized logging may retain stdout. Anyone with log access can read the generated password until it is changed. The comment says it is not shown again, but it is already written to a log stream.

**Impact:** Credential exposure to anyone with access to service logs or deployments that capture stdout; if logs are archived or accessible to more people than the database, the owner account is easier to compromise. This is a confirmed code-level secret leak, though its severity depends on log access controls.

### F2 — Production environment/secret documentation is incomplete (Low)

- `carregarConfig` reads environment variables such as `SITE_URL`, `COOKIE_SEGURO`, `PORT`, `HOST`, `DB_PATH`, provider keys/base URLs/model lists and chat limits (`src/config.js:157-190`).
- There is no checked-in `.env.example` or deployment checklist describing required production values; README only says env names are in code/change records. `.gitignore` does exclude `.env`, `.env.*`, SQLite files, `node_modules/` and `.DS_Store`, and no `.env` file is present in the workspace.
- Local CLI scripts intentionally print secrets once (`scripts/criar-chave.js` prints the new API key; `scripts/criar-dono.js` expects a password via CLI/env). That is expected for local administration, but operators need instructions not to run them in captured CI logs or paste output into tickets/chat.

### F3 — Verified clean items (no finding)

- Secret-pattern grep over tracked files found no hardcoded production API keys, passwords or tokens.
- `package.json` production dependency set is `ragmotor@0.4.0`; `package-lock.json` pins integrity hashes. `npm audit --omit=dev` reported **0 vulnerabilities**.
- Chat provider error handling goes through `ragmotor`'s secret redaction for provider errors (`node_modules/ragmotor/src/errors.js`), and application chat logs store only metadata; no model key or question/answer text is written by the app's `chat_logs` code.
- The server returns generic messages for unexpected errors while stack details remain in server logs.

## Proposed correction

1. Remove the plaintext password from normal stdout logging in `src/server.js`. Choose one owner-approved bootstrap method:
   - require `DONO_SENHA` (or an `--senha`/CLI equivalent) when creating a new database; or
   - write the generated one-time password to a file with restrictive permissions (`0600`) and print only the file path; or
   - use an interactive TTY-only prompt that fails in non-interactive/CI runs.
   If any one-time display remains, force a password change on first login and never duplicate it in structured logs.
2. Add a checked-in `.env.example`/deployment section documenting required production variables with placeholder values only, including at least `SITE_URL`, `COOKIE_SEGURO=1`, database path/permissions, provider/model configuration and a note never to commit real keys.
3. Add a documented incident checklist for leaked keys/passwords: revoke API key in panel, rotate owner password if exposed, review recent article edits and moderation actions, inspect logs, and redeploy via approved process only.
4. Keep secret-output CLI behavior intentional; add clear warnings in script output/help not to capture or paste the secret.
5. Add tests ensuring first-boot startup does not contain the generated password in stdout or that the configured bootstrap flow requires explicit secret input; verify error logs do not include provider keys.

## Impact

- Removes a plaintext owner credential from long-lived process logs.
- Gives operators a clear list of required production environment settings, reducing accidental insecure deployment (for example missing `SITE_URL` or `COOKIE_SEGURO`).

## Risks

- **Bootstrap friction:** requiring a secret/CLI input can break unattended first boot; provide a clear, owner-approved provisioning path.
- **File handling:** a one-time password file must have restrictive permissions and be removed after use; otherwise it becomes another secret leak.
- **Rotation:** changing generated-password behavior should not lock out existing deployments; apply only to new database bootstrap or document migration.
- **Log access assumption:** if production does not persist stdout, risk is lower, but logging secrets is still unsafe practice.

## What not to do

- Do not replace the random password with a hardcoded/default password.
- Do not commit `.env`, real API keys, session tokens or database files.
- Do not print generated passwords/keys to CI logs, chat, screenshots or issue trackers.
- Do not touch production logs, environment files, VPS, DNS, Caddy or Hostinger from this proposal without explicit owner approval.
