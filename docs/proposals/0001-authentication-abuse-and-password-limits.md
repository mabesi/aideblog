# 0001 — Authentication abuse protection and password limits

**Status:** Proposed, not applied. Owner approval required before any code change.  
**Severity:** High if the login endpoint is exposed to the untrusted internet; Medium on a restricted network.  
**Theme:** Login brute force, account enumeration timing, synchronous password hashing and unlimited password input.

## Context

The blog has a single password login endpoint, `POST /entrar`, used by owners, moderators and members. Accounts are created by an owner in the panel or seeded on first boot. The owner account protects the entire administration panel, including users, roles, API keys, FAQ content and article approval.

The audit reviewed `src/app.js`, `src/services/usuarios.js`, `src/lib/senha.js` and `src/lib/http.js`. No request-rate limiter, lockout, backoff or login audit mechanism exists anywhere in the application except the separate chat limiter.

## Findings

### F1 — No login throttling or lockout (High if internet-facing)

- `rotaEntrarPost` (`src/app.js:1082-1112`) reads `email` and `senha`, calls `autenticarUsuario` and immediately creates a session on success. There is no per-IP, per-email or global attempt counter, delay, lockout or challenge.
- `autenticarUsuario` (`src/services/usuarios.js:103-108`) simply looks up the email and verifies the password; it has no state for recent failures.
- Failed logins return the same generic Portuguese message (`src/app.js:1096-1102`), which is good for avoiding direct credential confirmation, but does not slow guessing.
- The seeded owner email is present in the repository (`src/db/seed.js:365`) and the login form does not require an extra factor. A password-guessing campaign against the owner account is therefore practical if no external protection exists.
- No external reverse-proxy rate limiting can be assumed from this repository; production configuration was not inspected by instruction.

**Impact:** An attacker can repeatedly guess credentials for owner/moderator accounts. Compromise of one owner account yields full site control. Failed attempts also consume server CPU (see F2).

### F2 — Synchronous scrypt and unbounded password length allow cheap CPU exhaustion (Medium)

- Password verification uses `crypto.scryptSync` (`src/lib/senha.js:5`, `src/lib/senha.js:14`). `scryptSync` blocks the Node.js event loop for every attempt against an existing account.
- `validarUsuario` enforces a minimum of 8 characters but no maximum (`src/services/usuarios.js:41`, `src/services/usuarios.js:69-74`). The login handler also passes the submitted password straight to `verificarSenha` with no length cap (`src/app.js:1086`, `src/app.js:1095`).
- Request bodies are allowed up to 1 MiB (`LIMITE_CORPO_PADRAO` at `src/lib/http.js:6`, enforced in `src/lib/http.js:16-27`). A request can therefore submit a very large password string to a login attempt.
- During the audit, a local in-memory login with the test owner password confirmed that a successful login reaches the synchronous scrypt path; the code path is direct and has no admission control.

**Impact:** Many simultaneous login requests can block request handling for other users and consume memory/CPU. Even a single large submitted password exercises the password-derivation code path unnecessarily.

### F3 — User/email timing difference (Low)

- `autenticarUsuario` returns `null` immediately for an unknown email (`src/services/usuarios.js:104-105`), while a known email runs scrypt before returning (`src/services/usuarios.js:105-106`). Even with a generic error message, response time differs measurably. This can help an attacker enumerate valid account emails, including owners and moderators.

## Proposed correction

1. Add server-side login admission control before password derivation:
   - Track failed attempts per normalized email hash and per trusted client IP.
   - Apply progressive delay/backoff and temporary lockout with a configurable threshold/window.
   - Keep state bounded and clean up old entries; avoid storing raw passwords or raw submitted secrets in logs.
   - Return the same Portuguese error for invalid email, invalid password and locked/rate-limited attempts as appropriate, with a clear wait time only where the owner wants it exposed.
2. Cap accepted password length on account creation and login (for example 128 or 256 characters) and reject overlong input with a field-level Portuguese message. Do not silently truncate passwords.
3. Move password verification and generation off the synchronous API (`crypto.scrypt` async or worker pool), preserving the existing salted scrypt format, or at minimum pair it with strict admission control.
4. For unknown emails, perform a dummy password derivation of comparable cost so timing does not reveal whether the account exists. Ensure all paths return the generic failure message.
5. Record minimal authentication security events server-side (timestamp, account id if known, outcome, hashed IP if the retention policy permits) and optionally alert the owner on repeated failures. Do not log passwords, session tokens or raw IP addresses without a retention decision.
6. Add tests for: repeated failed logins hit the configured limit; a successful login still works; IPv6 and `X-Forwarded-For` are not trusted blindly; overlong passwords are rejected field-by-field; unknown and known emails have comparable behavior where testable; lockout expires.

## Impact

- Brute-force resistance for owner, moderator and member accounts improves substantially.
- Login requests can no longer easily exhaust the event loop or occupy the request handler with unbounded password input.
- Legitimate users receive clear Portuguese messages consistent with the project convention.

## Risks

- **Lockout denial of service:** attackers could deliberately lock an owner account. Prefer short progressive lockouts or per-IP plus per-account counters with a recovery path, and do not permanently lock the last owner out.
- **Shared IP/NAT and IPv6:** IP-only limits can affect multiple users, while IPv6 rotation can bypass naive IP limits; combine IP and account signals.
- **Reverse proxy trust:** only use a client IP derived from trusted proxy headers when a trusted proxy configuration exists. Do not trust arbitrary `X-Forwarded-For` values from the public internet.
- **UX changes:** new error wording or challenge requirements must remain in Portuguese and be documented; existing test expectations may need coordinated updates.
- **Performance:** adding database writes per attempt needs indexing and cleanup.

## What not to do

- Do not apply this without recorded owner approval.
- Do not add a fixed default password, weaken the minimum password policy or store passwords in reversible form.
- Do not log submitted passwords, password hashes, session tokens or API keys.
- Do not rely on client-side JavaScript throttling or hidden form fields.
- Do not perform production deploy, VPS, DNS, Caddy or Hostinger changes as part of this proposal.
