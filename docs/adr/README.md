# Architecture decision records

## ADR-0001 Modular monolith
**Context**: small team, one product, needs to evolve fast but stay maintainable.
**Decision**: one Fastify service; features as encapsulated plugins under `server/src/modules/<feature>` with `routes.js` + `service.js`; cross-cutting code in `core/`.
**Consequences**: simple deploys and transactions; modules can be extracted later because boundaries are explicit.

## ADR-0002 SQLite first, Postgres-ready
**Context**: single classroom/company, low ops budget.
**Decision**: SQLite (WAL) via better-sqlite3 with versioned plain-SQL migrations.
**Consequences**: zero-ops, fast. For multi-instance or large tenants, port the SQL to Postgres (no ORM lock-in).

## ADR-0003 REST for writes, WebSocket for push
**Context**: security and testability of state changes.
**Decision**: every mutation is a validated, CSRF-protected REST call; the server broadcasts events. The socket only accepts ephemeral presence (`look`, `spot`, `activity`) with strict validation and rate limits.
**Consequences**: one authorization path; easy to test with `inject`; presence stays cheap and non-persistent.

## ADR-0004 Flexible chairs instead of fixed seats
**Context**: people move between tables and may bring their chair.
**Decision**: tables have `capacity` slots; `chairs` rows occupy slots and can move between tables; occupancy is a unique column on the chair.
**Consequences**: admins can add/remove chairs; carrying is an atomic update of `(pod_id, slot)`.

## ADR-0005 Team membership separate from seat
**Decision**: `users.team_id` (home team, used by org/tasks) is independent from the chair someone sits on.
**Consequences**: org reporting stays stable while people move around the room.

## ADR-0006 Derived avatar placement
**Decision**: clients derive each avatar's location from shared data (status, presence spot, chair, online) instead of streaming positions.
**Consequences**: low bandwidth, deterministic on all clients; walks are animated locally.

## ADR-0007 Curated local application-help retrieval
**Context**: Mate needs free-text and typo-tolerant application help without searching employee data or sending every question to a model provider. A separate service would add deployment and identity-propagation complexity before there is a measured scaling need.
**Decision**: keep knowledge retrieval under the `help` feature boundary. Load only Markdown files named in a reviewed manifest, build an in-memory SQLite FTS5 index with bounded edit-distance matching, and filter article audience using the authenticated role before ranking. Return source excerpts by default. Optional external generation requires explicit per-question consent, uses only authorized excerpts and citation validation, and falls back to retrieval if generation is unavailable or invalid.
**Consequences**: no persistent index or new runtime service; a build-time validator and human review govern the small static corpus. User-generated or operational data is excluded. The code is extraction-ready, not a microservice deployment. Citation and prompt checks reduce but cannot eliminate hallucination or abuse risk; external provider privacy/legal review remains a release gate.
