# Product

## Vision
A shared virtual workspace where a class or team can see availability, collaborate and visit common areas while administrative activity and team-specific work stay scoped to authorized users.

## Personas
| Persona | Wants | Features |
|---|---|---|
| **Student / team member** | find mates, get help, focus, have fun | character, seat & chair carrying, chat, status, boards, kudos, profile |
| **Instructor (Aakash Kale)** | broadcast, guide, assign work | Announcements channel (highlighted), notice board posts, pin messages, tasks, moderation |
| **Team lead** | run their team | assign/track team tasks, see team status in Org explorer |
| **Manager / founder** | see the whole operation and drill down | Org explorer (company → departments → teams → people), overview metrics, admin console |
| **App manager (admin)** | operate safely | people & roles, teams/org, chairs, feature flags, moderation, audit |

## Feature map (v0.1.0)
- **Room**: 3 front screens, instructor desk, team tables with flexible chairs, notice board (left wall), task board (right wall), kudos wall, entry/exit gates, and a common area with chess, virtual refreshments, sofa and massage recliners.
- **Presence**: live head/body gaze, typing/reading indicators, status above heads, walking to boards and out-of-office transitions.
- **Seating**: each pod starts with eight chairs, or one per member for teams larger than eight; all seeded students start at a chair in their home team. Empty slots are available for carrying; admins can add chairs/slots as the team grows, up to 32 positions per room table.
- **Chat**: Announcements, Everyone, My table (private to the table), Direct.
- **Work**: tasks with priority/status, team leads, notice board, kudos.
- **Team quizzes**: instructors and team leads publish multiple-choice quizzes; scores are server-calculated and team leaderboards appear after closing.
- **Polls and async stand-up**: team-scoped poll voting and daily update submissions, with configured retention for stand-up entries.
- **Laptop tools**: simulated terminal examples, local-device notes and a 25-minute focus timer.
- **Mate application guide**: role-filtered, cited retrieval from approved app documentation, with typo-tolerant search; optional external generation requires explicit opt-in.
- **Org**: hierarchy of units → teams → people with live status and task load.
- **Profile**: stylized character appearance (including eight female hair silhouettes), bio/skills/GitHub, status, tasks, kudos, sessions.
- **Admin**: overview, people, organisation, tables & teams, seating, tasks, notices, feature switches, moderation, audit log.

## Roadmap / Backlog

| Priority | Remaining item | Current state / acceptance boundary |
|---|---|---|
| P0 | Production security and privacy gate | External security review, MFA, approved retention/consent, monitoring, incident response and restore drill are not complete. |
| P0 | Production load and reliability | Single-instance SQLite/WebSocket app; no capacity claim, load/soak evidence, HA or operational SLO is established. |
| P1 | Enterprise identity and provisioning | OIDC SSO, MFA integration, SCIM, invitation expiry and managed deprovisioning are not implemented. Admin-created accounts and one-time passwords are the current workflow. |
| P1 | Multi-workspace tenant isolation | `workspace_id` query/event/cache scope, tenant administration and cross-tenant security tests are not implemented. |
| P1 | Polls in Announcements | Polls exist in Team tools, but are not attached to Announcements messages. |
| P1 | Managed calendar and sessions | The wall calendar is illustrative; no scheduling API, invitations, attendance or reminders exist. |
| P1 | Quiz enhancements | Timed rounds, reusable question banks and front-screen leaderboards are not implemented. |
| P1 | Breakout rooms | Temporary rooms with independent membership, presence and chat are not implemented. |
| P1 | Runtime scale architecture | For multi-instance operation, evaluate Postgres plus shared Redis/WebSocket fan-out and rate limits; prove migration and capacity with tests before rollout. |
| P1 | Accessibility verification | Automated/manual keyboard, screen-reader, reduced-motion and WCAG 2.2 AA audit is outstanding. |
| P2 | Enterprise work integrations | Evaluate identity directory, calendar, issue trackers, CI and knowledge-system integrations with explicit permissions and provenance. |
| P2 | Cross-business-unit workflows | Add configurable workspaces, project/program rollups and manager-to-team views only after tenant and role boundaries are designed. |
| P2 | More realistic authored avatars | Current characters are stylized procedural geometry. Future improvement must use original code/artist-authored assets or explicitly approved $0 assets; no photoreal rigged models are included. |

This backlog is intentionally explicit. A visual mockup or simulated screen does not imply the corresponding integration exists. Prioritize after user research, data classification, supported-device/concurrency targets, budget, identity provider and operational owners are confirmed.

For phased ownership, dependencies and measurable acceptance criteria, see the [Final Product Roadmap](ROADMAP.md).
