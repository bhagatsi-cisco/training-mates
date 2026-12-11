| PUT | `/api/me/preferences` | `{autoRotate?, cameraMode?: 'orbit'|'tpp'|'fpp', nameTags?, controlsExpanded?, rotationSpeed?, handshakes?}`; saved to the signed-in account |
# HTTP API

All endpoints are JSON. Authenticated by the `HttpOnly` session cookie. Every state-changing request (POST/PUT/PATCH/DELETE) must send `X-CSRF-Token` (returned by login and `GET /api/auth/me`) and, from browsers, an allow-listed `Origin`. Unknown body fields are rejected (`400 validation_error`).

Errors: `{ "error": "<code>", "details"?: [...] }`.

## Auth
| Method | Path | Who | Notes |
|---|---|---|---|
| POST | `/api/auth/login` | anyone | `{username, password}` → `{user, csrfToken}`; rate-limited + per-user lockout |
| POST | `/api/auth/logout` | user | |
| GET | `/api/auth/me` | user (also pending password change) | `{user, csrfToken}` |
| POST | `/api/auth/change-password` | user | `{currentPassword, newPassword}`; revokes other sessions |

## Me & people
| Method | Path | Notes |
|---|---|---|
| POST | `/api/me/onboarding` | `{avatar}` first-visit character, sets `onboarded` |
| PUT | `/api/me/avatar` | character `{body: male\|female, skin, hair, hairStyle, shirt, outfit, pants, shoes?, fit?, glasses, headphones, beard}` |
| PUT | `/api/me/preferences` | `{autoRotate?, cameraMode?: 'orbit'|'tpp'|'fpp', nameTags?, controlsExpanded?, rotationSpeed?, handshakes?}`; saved to the signed-in account |
| PUT | `/api/me/profile` | `{title?, bio?, skills?[], github?}` |
| PUT | `/api/me/status` | `{status, statusText?}`; status ∈ available, focus, meeting, pairing, debugging, shipping, learning, break, lunch, outside |
| GET | `/api/me/sessions` | active sessions |
| POST | `/api/me/sessions/revoke-others` | |
| GET | `/api/users/:id` | public profile + chair + online |

## Classroom
| Method | Path | Notes |
|---|---|---|
| GET | `/api/classroom` | snapshot: me, settings, pods, chairs, users, online, presence; activity and message-count stats are admin-only |
| GET | `/api/pods/:id/summary` | team summary; task counts are available to team members and staff |
| POST | `/api/seat` | signed-in users: `{podId, slot, carry?}` — sit on an empty chair, or carry your chair to a free slot (up to 32 slots per table) |

## Chat
| Method | Path | Notes |
|---|---|---|
| GET | `/api/chat/history` | `channel=announcements\|global\|pod\|dm`, `podId`, `peerId`, `before`, `limit` |
| POST | `/api/chat/messages` | `{channel, podId?, peerId?, body}` |
| DELETE | `/api/chat/messages/:id` | instructor/admin; not DMs |

## Notices, tasks, kudos, org
| Method | Path | Who |
|---|---|---|
| GET | `/api/notices` | user |
| POST | `/api/notices` | instructor/admin — `{title, body, kind?, pinned?, postToChat?}` |
| POST | `/api/notices/from-message/:id` | instructor/admin — pin a chat message |
| PATCH/DELETE | `/api/notices/:id` | instructor/admin (system notices: admin) |
| GET | `/api/tasks` | user — filters `assigneeId`, `podId`, `status`; students see their own and their team's tasks |
| POST | `/api/tasks` | staff, or team lead for own team |
| PATCH | `/api/tasks/:id` | manager: any field; assignee: `status` only |
| DELETE | `/api/tasks/:id` | manager |
| GET/POST | `/api/kudos` | user — `{toId, message}` (≤140 chars, 10/hour) |
| GET | `/api/org` | user — units + task stats |

## Team quizzes
| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/api/quizzes` | user | students see live/closed quizzes for their home team and all-team quizzes; team leads also see their own team's drafts |
| GET | `/api/quizzes/:id` | eligible team member or staff | drafts are manager-only; answer keys are never returned |
| POST | `/api/quizzes` | instructor/admin or team lead | `{title, description?, podId?, questions:[{prompt, choices[], correctOption, points?}]}`; creates draft |
| POST | `/api/quizzes/:id/publish` | quiz manager | makes a draft live |
| POST | `/api/quizzes/:id/answers` | eligible student | `{questionId, option}`; one immutable answer per question |
| POST | `/api/quizzes/:id/close` | quiz manager | closes submissions and reveals each student's results |
| GET | `/api/quizzes/:id/leaderboard` | eligible team member or staff | team scores are available after close |

## Chess
`GET /api/games/chess` lists games and `GET /api/games/chess/:id` provides the board for players and spectators. Authenticated users can `POST /api/games/chess`, `POST /api/games/chess/:id/join`, `POST /api/games/chess/:id/move` with `{from, to, promotion?, revision}`, or `POST /api/games/chess/:id/end` to cancel or resign. Moves are checked on the server.

## Collaboration
`GET /api/polls` lists polls visible to the caller. Staff and leads of a team can create with `POST /api/polls`; eligible users vote with `POST /api/polls/:id/vote` and poll managers can close with `POST /api/polls/:id/close`. `GET /api/standups` lists today's stand-ups for the caller's authorized team scope; `PUT /api/standups/me` saves `{yesterday, today, blockers}`. Stand-up text is retained for 30 days.

## Mate Help / RAG
| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/api/help/capabilities` | signed-in user | `{ragEnabled, externalModelEnabled}`; reports whether opt-in generation is configured |
| POST | `/api/help/respond` | signed-in, onboarded user | `{question, useExternalModel?}`; question is 2-500 chars, external model opt-in defaults to false; maximum 8 requests per account/minute |

The response contains `{answer, sources, mode}`. `sources` includes article ID, title, section and the matched excerpt; `mode` is `retrieval`, `generated`, `retrieval_fallback` or `refusal`. The server filters the curated knowledge manifest by the authenticated role before search/ranking. It never accepts a caller-supplied role, article audience, topic or retrieval scope. Local retrieval is the default. If configured, selecting external generation sends the question and already-authorized excerpts to the provider; unconfigured/invalid generation falls back to local retrieved text.

## Admin (role `admin`)
`/api/admin/overview`, `/api/admin/audit`, `/api/admin/settings` (GET/PATCH), `/api/admin/users` (GET/POST), `/api/admin/users/:id` (PATCH), `/api/admin/users/:id/reset-password`, `/api/admin/users/:id/revoke-sessions`, `/api/admin/pods` (GET), `/api/admin/pods/:id` (PATCH: name, topic, color, unitId, leadUserId), `/api/admin/pods/:id/chairs` (POST `{slot}`), `/api/admin/chairs/:id` (DELETE), `/api/admin/seats` (PUT `{userId, podId|null, slot}`), `/api/admin/units` (POST), `/api/admin/units/:id` (PATCH/DELETE), `/api/admin/messages` (GET).

`POST /api/admin/users` accepts `{username, displayName, title?, role, teamId?}`. Students require a valid team and are assigned a home chair. The response includes the account and a generated `tempPassword`, shown once; it is not returned by later directory reads. The account must change it at first sign-in. Password reset similarly returns one new temporary password and revokes other sessions.

## WebSocket `/ws`
See [ARCHITECTURE.md](ARCHITECTURE.md#realtime-protocol).
