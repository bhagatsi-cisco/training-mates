# Security

Everyone using Training-Mates is a developer and can read the source, so security relies on server-side enforcement only — never on hidden UI.

## Threat model (summary)

| Threat | Control |
|---|---|
| Credential stuffing / brute force | per-IP login rate limit, per-username lockout (5 / 15 min), constant-time response for unknown users, scrypt hashing |
| Session theft | opaque 256-bit tokens, stored hashed; `HttpOnly`, `SameSite=Strict`, `Secure` + `__Host-` prefix in production; idle (12 h) and absolute (7 d) expiry; revoke on password change/reset/disable; "sign out other sessions" |
| CSRF | per-session token in `X-CSRF-Token` + `Origin` allow-list on every write |
| Cross-site WebSocket hijacking | `Origin` allow-list + valid session and completed onboarding required before upgrade; sockets re-validated every 30 s |
| Privilege escalation | role checks in `core/guards.js` on every route; strict schemas reject unknown fields (e.g. `role`, `senderId`); admins cannot demote/disable themselves |
| Horizontal data access | table chat only for people seated there; DMs only for the two participants (admins can't read DMs); task details and statistics are scoped to the assignee, their team, team leads and staff; assignees may change status only |
| Activity privacy | typing/reading activity and activity-panel settings are delivered only to admins; last-login times are not returned to other ordinary users |
| Application RAG | authenticated and rate-limited; curated manifest only; audience filtered by the server before retrieval; no database, chats, profiles, tasks, audit records, credentials or arbitrary repository files are indexed |
| Optional answer generation | disabled unless provider settings exist and the user opts in for that answer; only the question and role-authorized excerpts are sent; no tools or private records are supplied; missing/invalid citations fall back to retrieved excerpts |
| Public demo credentials | fixed demo passwords are accepted only by a non-production launcher that creates a temporary database and binds to loopback; never use them against the persistent workspace or a public host |
| XSS | UI never uses `innerHTML`; strict CSP (`script-src 'self'`, no inline script, `object-src 'none'`, `frame-ancestors 'none'`); GitHub links built from a validated username |
| Spoofed / abusive input | zod validation, length limits, control/bidi/zero-width characters stripped, rate limits (chat, seat moves, status, kudos, WS presence) |
| Clickjacking | `frame-ancestors 'none'`, `X-Frame-Options` |
| Data exposure in logs | cookies/CSRF headers redacted; generic `internal_error` responses |
| Secrets in repo | `.env`, DB files and credential CSVs are git-ignored; seed writes one-time passwords to a `0600` file |

## Operational checklist (production)

- [ ] Serve over HTTPS only; set `NODE_ENV=production` and `APP_ORIGIN=https://…`.
- [ ] `TRUST_PROXY=true` only behind a trusted proxy.
- [ ] Persist and back up the `/data` volume; restrict file permissions.
- [ ] Owner confirms one-time passwords were distributed, then securely deletes the local `initial-credentials-*.csv`; do not open, copy, or commit it. The current local copy is mode `0600` and Git-ignored.
- [ ] Run `npm audit` for `server/` and `web/` in CI; keep dependencies patched.
- [ ] Review the audit log (Admin → Audit log) for repeated `auth.login_failed`.
- [ ] Before enabling external Mate generation, review provider retention/processing terms and employee notice/consent with the organisation's privacy and legal owners.
- [ ] Keep RAG ingestion limited to the explicit reviewed manifest; verify role-specific source filtering after every corpus or retriever change. Build-time credential patterns are only a lightweight check, not DLP.
- [ ] Keep published demo credentials confined to `npm run demo`; verify the temporary demo DB is removed after shutdown and never copy demo users into the real database.

## Local verification record (2026-12-10)

- The backend suite passes, including role-demotion revocation for an already-open admin socket; this is not an external penetration test.
- Production dependency audits report zero known advisories for both `server/` and `web/` at the time checked.
- A restricted SQLite backup was restored to a temporary path and passed `integrity_check`; 35 users, 33 seated students, and 42 chairs were preserved. This validates the local backup file, not an off-site disaster-recovery plan.
- The real database is a single-instance local SQLite deployment. HTTPS hosting, MFA, external security review, retention approval, load/soak testing, monitoring/alerts, and a production restore drill remain release gates.
- Mate now uses a reviewed Markdown allowlist, local in-memory FTS5 plus bounded typo matching, role-filtered retrieval and citations. Prompt/secret/abuse checks and citation validation are defense-in-depth, not a proof against every injection, harmful prompt or hallucination. External generation has not been verified against an organisation-owned Groq account.
- The public README demo accounts are created only in a freshly generated temporary database on `127.0.0.1`; do not reuse their passwords in any shared environment.

## Reporting

Report vulnerabilities privately to the app manager (admin) — do not open public issues.
