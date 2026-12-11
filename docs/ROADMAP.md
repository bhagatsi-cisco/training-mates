# Final Product Roadmap

**Status:** implementation baseline reviewed 2026-12-10. This repository is a local, single-organisation prototype; it is not production-certified, multi-tenant, or validated for a large-company rollout. This roadmap is the complete remaining scope found in the prior product and release plans. It is not a claim that external approvals or infrastructure already exist.

## Shipped Baseline

- Account/password onboarding, admin user creation, one-time password reset, home-team seating, role guards and audit trail.
- Shared 3D classroom, camera modes, presence, movement, greetings, common-area simulations, multiplayer chess, chat, notices, tasks, kudos, quizzes, polls and async stand-ups.
- Admin and instructor capabilities, organisation tree, local-device notes, focus timer and simulated laptop terminal.
- Curated role-filtered Mate RAG, explicit source manifest, FTS5/fuzzy retrieval, citations, external-model opt-in and local fallback.
- Isolated disposable local demo, full README, API/security/architecture/knowledge docs and editable product/member and technical decks.
- Original procedural female hairstyle silhouettes for the eight existing style choices. Characters remain stylized low-poly geometry, not realistic skinned human models.

## Phase 0: Owner Decisions and Pilot Scope

**Owner:** product sponsor, information-security owner, privacy/legal owner, IT identity owner.

- Select initial business units, pilot cohort, supported devices/browsers and target simultaneous users per room.
- Decide tenant model, data classification, residency, retention/deletion, consent and audit policy before exposing multiple business units.
- Identify identity provider, MFA policy, domain ownership, approved deployment host/region, RTO/RPO and accountable on-call team.
- Decide zero-budget constraints for all third-party assets and services. Existing assets still have license terms; do not strip attribution or assume “free” means unrestricted.

**Acceptance:** signed scope and role/data matrix; approved privacy/security threat model; numeric availability, latency, capacity and recovery targets; named operational owner. No production rollout before this phase is approved.

## Phase 1: Enterprise Identity and Tenant Isolation

**Owner:** application engineering + IT identity/security.

- Add OIDC SSO and MFA through the selected identity provider, secure account linking, logout/revocation and recovery.
- Add managed invitations with expiry and one-time use, plus SCIM or an approved lifecycle sync for provisioning/deprovisioning. Keep current admin-created accounts as a local/demo fallback only if policy permits.
- Design tenant/workspace identity and add workspace scope to users, teams, org units, tasks, chat, polls, quizzes, help permissions, settings, audit events, caches and WebSocket fan-out.
- Define cross-business-unit roles: member, team lead, manager, product owner, instructor, support/operator, workspace admin and platform admin. Enforce least privilege server-side; never let a UI role choose a tenant or scope.

**Acceptance:** migration/rollback tested on fresh and existing cloned databases; negative tests prove cross-tenant HTTP, WebSocket, RAG, search, export and cache isolation; concurrent provisioning/deprovisioning and role-change tests; external identity integration tested in an approved staging tenant.

## Phase 2: Complete Daily Collaboration Workflows

**Owner:** product + application engineering.

- Integrate poll creation/voting/results into Announcements messages while retaining current team-scoped polls.
- Replace the illustrative team-week wall with a managed schedule/session API: timezone, recurrence, organizer, invitees, visibility, cancel/update, reminder policy and calendar export/integration only after privacy scope is approved.
- Add quiz question banks, timed rounds, attempts/retry policy, anti-cheat expectations and opt-in leaderboard display. Keep answer keys server-only.
- Add breakout rooms with explicit membership/capacity, expiry, independent chat and presence, host controls, join/leave audit and no unintended data carryover.
- Extend daily-work support for non-engineering units through configurable templates, handoffs, blockers and role-specific summaries, not software-only assumptions.

**Acceptance:** API/UI workflows have role/tenant authorization tests, retention behavior, concurrency tests and accessible keyboard alternatives. Product owner approves detailed workflow and retention rules before schema changes.

## Phase 3: Manager and Cross-Unit Usefulness

**Owner:** product design + pilot users + analytics/privacy owners.

- Validate manager views for multiple teams and product owners across business units. Show only approved workload, blockers and ownership summaries.
- Add configurable org-level rollups and drill-down that avoid exposing private messages, sensitive personal information or unapproved activity surveillance.
- Prioritize integrations (directory, calendar, issue tracking, CI, knowledge) using customer discovery. Each integration needs scoped credentials, data minimization, provenance, revocation and failure handling.
- Evaluate whether collaboration outcomes improve through a pilot; do not infer productivity from avatar presence or movement.

**Acceptance:** user research and success measures approved; all displayed fields mapped to an authorization rule and source-of-truth owner; no fabricated live telemetry.

## Phase 4: Reliability, Scale and Operations

**Owner:** platform/SRE + database owner.

- Establish baseline capacity and performance on the supported reference device/network before choosing architecture.
- If multi-instance or measured load requires it, migrate SQLite to Postgres and move presence/fan-out/rate-limit coordination to a managed shared service such as Redis/pub-sub. Keep migrations additive, rehearsed and reversible.
- Add TLS deployment, secrets management/rotation, MFA-protected administration, structured redacted logs, metrics, tracing, alerts, health/readiness probes, incident response, on-call and rollback.
- Implement encrypted, off-site backups and a timed restore drill. Define retention and deletion for relational data, audit events, RAG questions and provider traffic.
- Run load, soak, reconnect, failure-injection and disaster-recovery tests against agreed targets. Do not copy production data into demo/test environments.

**Acceptance:** measured p95 and capacity report; RTO/RPO restore proof; no critical/high open findings; operational owner signs service readiness. Do not split microservices until a module has independently measured scaling or deployment needs and a clear identity/transaction contract.

## Phase 5: Accessibility, Usability and Visual Quality

**Owner:** design + accessibility specialist + application engineering.

- Complete keyboard-only, screen-reader, zoom/reflow, contrast, reduced-motion and mobile/touch review against WCAG 2.2 AA; provide 2D alternatives for 3D-only actions.
- Run cross-browser/WebGL/context-loss tests and visual regression checks at supported viewports.
- Improve character anatomy/animation only with original procedural geometry or approved $0 assets whose license is explicitly reviewed. The current hair styles are original code and still stylized; photo-real characters require skilled authoring and cannot be promised by selecting an unreviewed download.
- Preserve the existing NYC image's license/credit if it remains. If the requirement becomes “no third-party license terms at all,” replace that image with original procedural scenery; do not redistribute it as license-free.

**Acceptance:** signed accessibility audit, reproducible viewport test suite, reduced-motion check and approved asset provenance for every shipped visual asset.

## Phase 6: RAG Governance and Knowledge Freshness

**Owner:** documentation owner + app security/privacy owner.

- Keep `docs/knowledge/manifest.json` as the sole content allowlist; review audience scope, update date and claims on every feature/release change.
- Add integration tests for article recall, typo queries, role boundaries, injection, abusive input, likely secrets, citation validity and no-match behavior.
- Decide whether external generation is permitted by enterprise policy; validate provider terms, region, retention, DPA, employee notice, consent, budget and live account behavior before enabling it.
- If corpus size or latency requires a separate search service, maintain the same auth identity and role filtering before candidate retrieval; version the index atomically, isolate tenants and test stale-index revocation.

**Acceptance:** human article review, no sensitive sources, measured retrieval quality per role, prompt-injection red-team results and approved provider/data policy. Current prompt checks are defense-in-depth and not a guarantee of harmless or correct generation.

## Final Release Gate

All phases above are open until their acceptance evidence is recorded. A public or MNC release requires product, security, privacy, IT identity, SRE and accessibility sign-off; a passing unit-test suite alone is not a release approval.