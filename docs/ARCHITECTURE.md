# Architecture

Training-Mates is a **modular monolith**: one deployable Node.js service that serves the API, the realtime channel and the built web client. Features are isolated in modules with explicit dependencies so any module can later be extracted into its own service.

```mermaid
flowchart LR
  subgraph Browser
    P[pages/*] --> F[features/*]
    F --> S[scene/* three.js]
    F --> SH[shared/* api · ui · realtime]
  end
  SH -- REST (CSRF, JSON) --> API
  SH <-- WebSocket /ws --> HUB
  subgraph Server [Fastify server]
    API[modules/*/routes.js] --> SV[modules/*/service.js]
    HUB[core/realtime/hub.js] --- PR[modules/presence]
    SV --> DB[(SQLite · core/db)]
  end
```

## Repository layout

```
server/
  src/
    app.js                 composition root: plugins, security hooks, module registry
    core/                  cross-cutting, feature-agnostic
      config.js  crypto.js  http.js (errors, validation, limiter)  guards.js (authn/authz)
      audit.js   db/ (migrations, runner)   realtime/hub.js (socket registry + fan-out)
    modules/               one folder per business capability
      auth/        sessions, login/logout, password change
      users/       profile, status, character, sessions, directory, admin user management
      settings/    feature flags & branding
      classroom/   pods (teams/tables), flexible chairs, seating, room snapshot
      chat/        channels (announcements, global, pod, dm), moderation
      notices/     notice board
      tasks/       task assignment & tracking
      quizzes/     team-scoped multiple-choice quizzes and scoring
      kudos/       peer recognition
      org/         org hierarchy (company → division → department → group)
      presence/    WebSocket endpoint, gaze/spot/activity relay (ephemeral)
      admin/       overview metrics, audit log
      help/        role-filtered application-help retrieval
      web/         HTML page routing with server-side guards
  seed/roster.js           initial organisation data
  scripts/                 seed / migrate / reset-password
  test/                    node:test suites per area
web/
  index.html classroom.html profile.html admin.html     (Vite multi-page entries)
  src/
    shared/    api client (CSRF), DOM helpers (no innerHTML), realtime client, constants, styles
    scene/     three.js engine, room & walls, furniture, articulated avatars, world (movement/pathing/picking)
    features/  chat, boards, org explorer, onboarding, status, avatar editor, profile card, account,
           laptop tools and Mate app guide
    pages/     page composition only (login, classroom, profile, admin)
  docs/knowledge/  reviewed allowlist of user-facing help articles
```

**Rules of the road**

- `core/` never imports from `modules/`. Modules depend on `core/` and, where unavoidable, on another module's *service* (never its routes).
- Each module is a Fastify plugin (encapsulated). Admin endpoints live in the module that owns the data (high cohesion).
- `pages/` compose `features/`; `features/` use `shared/` and `scene/`; `scene/` knows nothing about the API.

## Help retrieval boundary

Mate is implemented inside `server/src/modules/help`, not as a separate network service. The route resolves the authenticated role, and `knowledge.js` filters the explicit `docs/knowledge/manifest.json` allowlist before it searches. An in-memory FTS5 index plus bounded edit-distance matching returns source article/section excerpts. The index is rebuilt at startup and never contains chats, user records, audit rows, credentials, or arbitrary repository files. External generation is a per-question opt-in and is not part of local retrieval. See [Knowledge Operations](knowledge/README.md) and [ADR-0007](adr/README.md).

## Data model (SQLite, migrations in `server/src/core/db/migrations`)

| Table | Purpose |
|---|---|
| `users` | identity, role (`admin`/`instructor`/`student`), character JSON, status, profile, `team_id` |
| `sessions` | hashed opaque session tokens + per-session CSRF secret |
| `org_units` | tree of company/division/department/group with optional leader |
| `pods` | teams / tables: position in room, `chair_slots` (expandable positions), `unit_id`, `lead_user_id` |
| `chairs` | movable chairs: `(pod_id, slot)` unique, optional `occupant_id` (unique) |
| `messages` | chat for `announcements`, `global`, `pod`, `dm` (soft delete) |
| `notices` | notice board (`system`, `announcement`, `event`) |
| `tasks` | title, status, priority, assignee, team, creator |
| `quizzes` / `quiz_questions` / `quiz_answers` | team quiz lifecycle, hidden answer keys, and server-scored attempts |
| `kudos` | peer recognition |
| `settings` | feature flags (JSON values) |
| `audit_log` | security-relevant events |

The help FTS5 index is process-local and non-persistent; it is not part of the application SQLite schema. A multi-instance deployment can independently rebuild it from the same reviewed manifest, but knowledge versioning and rollout must be coordinated with the deployed application build.

Team membership (`users.team_id`) is deliberately separate from where someone sits (`chairs.occupant_id`): people can visit other tables without changing teams. New pods start with eight chairs, or more when their initial team has more than eight members; initial home teams are seated during migration/seed. Each table has twelve positions initially, and the slot ring can grow to 32 positions as chairs are added.

## Realtime protocol

Writes always go through REST. The WebSocket is used for **server → client events** and a tiny set of **ephemeral client → server presence messages**.

| Direction | Event | Notes |
|---|---|---|
| ← | `hello` | sent on connect |
| ← | `presence` | `{userId, online}` |
| ← | `seat.moved` | `{userId, from, to, carried}` |
| ← | `chat.message`, `chat.deleted` | scoped delivery (pod members / dm pair / everyone) |
| ← | `user.updated`, `settings.updated`, `classroom.changed` | |
| ← | `notices.changed`, `tasks.changed`, `kudos.created` | |
| ← | `quizzes.changed` | quiz created, published, closed, or answered |
| ← | `look`, `presence.spot`, `presence.walk` | relayed presence and validated walking position |
| ← | `presence.activity` | typing/reading activity delivered only to admins |
| ← | `handshake`, `presence.interaction`, `games.changed` | shared interactions and chess refresh |
| → | `look {x,y,z}` | where the user is looking (bounded, rounded) |
| → | `spot {notice\|tasks\|fun\|lounge\|screenLeft\|screenCenter\|screenRight\|commons\|null}` | walk to a wall feature, screen or common area |
| → | `walk {dx,dz}` | rate-limited directional step checked against room bounds and obstacles |
| → | `handshake {targetId}` | nearby online user, subject to opt-out and rate limits |
| → | `interact {action}` | nearby common-area station |
| → | `activity {typing\|reading\|null}` | |
| → | `ping` | |

Inbound messages are validated against enums/bounds and rate limited per socket (soft drop at 20 / 2 s, disconnect at 100 / 2 s).

## How the 3D room stays consistent

Every client derives each avatar's place from shared data (`World.desired()`):

```
outside status / offline without chair → walk out of the gate
presence spot (notice/tasks/fun)        → stand at that board
break / lunch / lounge                  → designated break position
instructor                              → instructor desk
has a chair                             → sit on it
otherwise                               → lobby
```

When data changes, `World.relocate()` plans a path around tables (circle-obstacle detours) and queues composable avatar actions (`walk`, `turn`, `pose`, `slide`). Chair carrying re-parents the chair mesh to the avatar while walking.

## Scaling path

The design keeps every scale-up step additive:

| Need | Step |
|---|---|
| More concurrent users per room | Establish capacity with production-like load and rendering tests; the client throttles gaze updates. |
| Multiple instances | Move `Hub` fan-out and rate limits to Redis pub/sub; sessions are already in the DB. |
| Bigger data / HA | Swap SQLite for Postgres (SQL is standard; migrations are plain SQL). |
| Many classrooms / companies | Add `workspace_id` to org_units/pods/users and scope every query (multi-tenant). `org_units` already models company → department → team. |
| New features (quizzes, polls, stand-ups) | New module folder + migration + feature flag + WS event; nothing else changes. See `CONTRIBUTING.md`. |
