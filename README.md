# Training-Mates

Training-Mates is a real-time shared workspace prototype for teams: a 3D room for presence and informal interaction, alongside practical work tools for chat, tasks, quizzes, polls, async stand-ups, notices and team discovery. This repository is a single-organisation, single-instance application; it is **not yet production-certified or validated for large-enterprise scale**.

## Quick Demo

Requires Node.js 20.11+ and npm. From this `frontend` directory:

```bash
npm run install:all
npm run build
npm run demo
```

Open http://localhost:8081 and use either disposable demo account:

| Role | Username | Password |
|---|---|---|
| Admin | `demo.admin` | `TrainingMates-Admin-Demo-2026!` |
| Team member | `demo.member` | `TrainingMates-Member-Demo-2026!` |

These public credentials work **only** with the demo launcher. It creates a fresh database in a temporary directory, binds to `127.0.0.1`, requires password change at first sign-in, and removes its database when stopped with Ctrl+C. It never uses the workspace database. If port 8081 is occupied, run `TRAINING_MATES_DEMO_PORT=8082 npm run demo` and use the printed URL. Never reuse these credentials on a shared or production deployment.

## Existing Local Data

For the already-seeded workspace installation, run `npm start` and open http://localhost:8080. Do **not** delete, reset or reseed `server/data/training-mates.db` to start the application. Existing real-user credentials remain private and are not documented here.

For a genuinely new installation only, `npm run seed` creates the initial roster and writes newly created one-time passwords to a private `server/data/initial-credentials-*.csv` file with restrictive permissions. Distribute each password privately and remove the export after the owner confirms delivery. Re-running seed does not reveal existing passwords or overwrite existing users. Admins can create new members through Admin → People → Add person; that generates a one-time password, assigns a student to a team/home chair, and requires first-use password change and character setup. The temporary password is shown once to the admin. Reset-password commands also print a one-time secret; never paste it into source, a ticket, a slide, chat, terminal logs or this README.

## Features

- **Shared room:** Orbit, TPP and FPP views; camera-relative walking; team tables and movable chairs; instructor station; notice, task and kudos boards; a still Manhattan photo through the rear window.
- **Presence and interaction:** user-selected availability, team-visible presence, direct interactions, waves and opt-out-aware handshakes. Seated desk, sofa and massage-chair greetings choreograph standing, handshake and return poses.
- **Team workflows:** announcements, room/table/direct chat; notices; tasks; peer kudos; role-scoped quizzes with server-calculated scores; team polls and async daily stand-up.
- **Common area:** virtual coffee, water and snacks; massage recliners; sofa; server-authoritative shared chess with spectators.
- **Laptop and help:** simulated terminal output, local-device notes, 25-minute focus timer, and Mate, a role-filtered application-help RAG guide.
- **Admin:** create and manage accounts, generate or reset one-time passwords, assign home teams, manage seating and organisation structure, moderate eligible messages, configure features and inspect the security audit log.
- **Profiles and organisation:** editable character/profile, sessions, team directory and organisation explorer with role-limited status/task summaries.

See [the member quick-start](docs/knowledge/laptop-and-guide.md), [the product and roadmap](docs/PRODUCT.md), the [final phased roadmap](docs/ROADMAP.md), and the presentation decks in [docs/presentations](docs/presentations/).

## Architecture

The app is deliberately a **modular monolith**, not a collection of network microservices. One Fastify process owns the API, WebSocket hub and SQLite connection; web features and Three.js scene code are separated by directory and ownership boundaries. This keeps local setup and transactions simple while leaving modules extractable when measured demand and operations justify it.

```text
server/src/core/       auth primitives, config, guards, audit, migrations, realtime hub
server/src/modules/    auth, users, settings, classroom, chat, boards, quizzes, games,
					   collaboration, help/knowledge, org, presence, admin, web
web/src/shared/        API + CSRF client, DOM helpers, realtime client, shared UI
web/src/features/      chat, boards, quizzes, laptop, RAG guide, profile, onboarding
web/src/scene/         Three.js room, furniture, avatars, cameras, movement and picking
docs/knowledge/        curated, allowlisted user-facing knowledge articles + access manifest
```

State-changing requests use validated, CSRF-protected REST routes; WebSocket events relay authorized shared state and validated ephemeral presence. SQLite is the local single-instance store. See [Architecture](docs/ARCHITECTURE.md), [API](docs/API.md), and [architecture decisions](docs/adr/README.md).

## Local Development

```bash
npm run install:all
npm run build                 # validates the RAG corpus, then builds the web client
npm test
npm start                     # serves on http://localhost:8080
```

Hot reload with a disposable DB: in separate terminals run `DATABASE_PATH=/tmp/training-mates-dev.db npm run seed`, `APP_ORIGIN=http://localhost:5173 DATABASE_PATH=/tmp/training-mates-dev.db npm run dev:server`, and `npm run dev:web`; open http://localhost:5173. The default server path points to the existing workspace database, so never seed/reset it as a development shortcut. To add a user to a real local installation, sign in as an admin and use the Admin console. To reset a user's password, `npm run seed -- --reset-password <username>` prints a new temporary password and revokes existing sessions; deliver it privately.

## Mate RAG

Mate retrieves from Markdown files explicitly listed in `docs/knowledge/manifest.json`. Build validation checks metadata, paths, dates, source presence and obvious token patterns. The server builds an in-memory SQLite FTS5 index and applies bounded edit-distance fuzzy matching. Article audiences are filtered using the authenticated role **before retrieval**; admin-only onboarding articles are not eligible for student/instructor searches. It never searches application databases, chats, profiles, tasks, audit records, credential exports, environment variables or arbitrary repository files.

Local retrieval is the default and returns source labels and excerpts. If an operator configures `GROQ_API_KEY` and `GROQ_MODEL`, a signed-in user may opt in for a generated answer; that sends the user's question plus already-authorized excerpts to Groq. The model has no tools or access to other application data. Answers need valid source citations or the app falls back to retrieved excerpts. Prompt-injection patterns, likely secrets and abusive requests are refused or kept local. These controls reduce risk but do not prove the generated text is free of hallucinations; verify important instructions against the cited source. Live provider integration has not been validated with an organisation-owned account.

To update the chatbot corpus, edit an allowlisted article, set its `updated` date, review the role audience, and run `npm run knowledge:check` and `npm run build`. For the retrieval policy and exclusions, see [Knowledge operations](docs/knowledge/README.md) and [Security](docs/SECURITY.md).

## Data, Simulations and Limitations

- Chat, accounts, seats, tasks, quizzes, polls and stand-up workflows persist in SQLite. Presence is shared live; the specific visible activity panel is admin-only.
- The classroom terminal, build text and screen effects are simulations. The terminal does not execute commands, and no coding agent, CI, deployment or company telemetry is connected.
- Notes are stored in browser local storage on one device; they are not shared or backed up by the application.
- The NYC view is a still Pexels photograph by [Lukas Kloeppel](https://www.pexels.com/photo/aerial-view-of-city-buildings-466685/) under the [Pexels License](https://www.pexels.com/license/), not live or navigable city data. Avatars are procedural stylized models, not photorealistic rigged human assets.
- The team-week calendar is illustrative and not managed by a scheduling API. Polls/stand-ups are not integrated into the Announcements chat channel.

## Security and Operations

The implementation includes scrypt password hashes, opaque hashed session tokens, forced first-use changes, CSRF/origin checks, role guards, scoped chat, strict schemas, rate limits, output-safe DOM helpers and audit records. Read the full [security model and release gates](docs/SECURITY.md). Do not expose the real SQLite database to an ephemeral host or public network.

Public or enterprise deployment is **not currently ready**. Required work includes organisation-approved HTTPS and durable storage, backup restore drills, monitoring/alerts, MFA/SSO, external security review, privacy/retention approval, tenant isolation, accessibility audit, production-like load/soak tests and supported operational ownership. The current SQLite/WebSocket process is single-instance; scaling needs shared presence/fanout and rate limits, likely Postgres and Redis, tenant scoping, tested migrations and measured capacity before rollout. These are plans, not shipped capabilities.

## Documentation and Presentations

- [Architecture](docs/ARCHITECTURE.md) · [API](docs/API.md) · [Security](docs/SECURITY.md) · [Product and roadmap](docs/PRODUCT.md) · [ADRs](docs/adr/README.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)
- [Non-technical product pitch and member guide](docs/presentations/training-mates-product-and-member-guide.pptx)
- [Technical architecture and scale deck](docs/presentations/training-mates-technical-briefing.pptx)

Regenerate presentations after updating product screenshots or slide content with `npm run presentations:build`. The source and slide-generation guide are in [docs/presentations](docs/presentations/README.md).
