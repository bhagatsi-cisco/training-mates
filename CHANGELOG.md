# Changelog

## Unreleased — 2026-12-10
- Added a curated, typo-tolerant application-help RAG guide with an in-memory FTS5 index, role-filtered retrieval, source excerpts, explicit external-provider opt-in, citation validation and local fallback.
- Added a knowledge manifest validator to the normal build and documented strict source exclusions and maintenance policy.
- Added an isolated localhost demo launcher with disposable demo users and temporary SQLite storage; documented safe startup and account-provisioning flows without exposing real-user credentials.
- Updated the full feature, security, architecture and enterprise backlog documentation; added editable investor/product, member onboarding and technical briefing presentations.
- Improved common-room chess-piece proportions and massage-recliner upholstery; removed decorative front-left lounge props; corrected door-aware station pathing and handshake choreography from lounge/recline poses.
- Added eight distinct original procedural female hairstyle silhouettes and cached shared strand geometry to avoid repeated GPU allocations; no external model assets were introduced.
- Added focused tests for role-filtered help retrieval, fuzzy matching, external-answer opt-in/fallback, prompt-injection refusal and one-time admin-created passwords.

## 0.1.0 — "Company OS"
- Character onboarding at first login: male/female + full customisation (skin, hair colour & style, outfit, colours, glasses, headphones, beard).
- Pods start with eight chairs (or one per member for larger teams), and the seeded roster is seated by home team; chairs can be carried to free slots.
- Walls: notice board (left), task board (right), kudos wall + entry/exit gates (back); decorative lounge corner removed in the later showcase pass.
- Work statuses (deep work, pairing, debugging, shipping, break, lunch, out of office…) shown above heads; breaks walk to the lounge, out-of-office walks out of the gate.
- Instructor Aakash Kale (instructor role, not admin): announcements channel, notice board posts, pin messages, tasks, moderation.
- Live multiplayer presence: head/body gaze, typing/reading indicators, walking to boards.
- Org hierarchy (company → division → department → group → teams → people) with Org explorer drill-down.
- Tasks with priorities, team leads; kudos; profile page with sessions management.
- Team quizzes: instructor/team-lead authoring, draft/publish/close lifecycle, private answer keys, server-side scoring, and team leaderboard.
- Admin console: organisation, tables & teams, chairs, tasks, notice board, new feature switches.
- Codebase restructured into `server/src/{core,modules}` and `web/src/{shared,scene,features,pages}`; docs added.
- Database migrations `002_company_os.sql`, `003_expandable_chairs.sql`, and `004_team_quizzes.sql`: upgrade older data, establish seated expandable chairs, and add team quizzes.

## 0.0.2
- Secure multi-user classroom: auth, chat, seat moves, admin console.

## 0.0.1
- 3D classroom prototype.
