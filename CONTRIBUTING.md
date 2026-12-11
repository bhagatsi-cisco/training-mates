# Contributing

## Setup
```bash
npm run install:all
npm run build
npm run demo        # isolated disposable DB, loopback only
npm test            # backend suites
```

For hot reload, use a dedicated temporary database; the default `DATABASE_PATH` points to the workspace database and may contain real local accounts. From the repository root, in separate terminals:

```bash
DATABASE_PATH=/tmp/training-mates-dev.db npm run seed
APP_ORIGIN=http://localhost:5173 DATABASE_PATH=/tmp/training-mates-dev.db npm run dev:server
npm run dev:web
```

The seed command writes one-time passwords under the selected database directory. Keep that export private and remove it after the test. Do not seed, reset or delete `server/data/training-mates.db` as a development shortcut.

## Conventions
- **Server**: ESM, Fastify plugins. Validate every input with `zod` (`z.strictObject`), throw `HttpError(status, code)`, call `audit()` for security-relevant actions, broadcast via `app.hub`.
- **Web**: build DOM with `el()` from `shared/ui.js` — never `innerHTML`. Calls go through `shared/api.js` (adds CSRF). Shared vocabulary lives in `shared/constants.js`.
- **Mate knowledge**: add user-facing help only under `docs/knowledge/`, list it in the manifest, choose the narrowest audience, and validate it with `npm run knowledge:check`. Never ingest runtime or user data.
- **Styling**: tokens in `shared/styles/base.css`, shared components in `components.css`, page-specific CSS next to the page.
- Keep comments for *why*, not *what*.

## Adding a feature module (checklist)
1. `server/src/core/db/migrations/00N_<name>.sql` — new tables (never edit applied migrations).
2. `server/src/modules/<name>/service.js` (data + rules) and `routes.js` (HTTP, validation, authz, events).
3. Register the plugin in `server/src/app.js` (`MODULES`).
4. Feature flag in `modules/settings/service.js` if it should be switchable.
5. Tests in `server/test/<name>.test.js` — include authorization (who must be denied).
6. UI in `web/src/features/<name>/`, wired from a page in `web/src/pages/`.
7. Document endpoints in `docs/API.md` and note it in `CHANGELOG.md`.

## Definition of done
- [ ] `npm test` passes; new authz paths have negative tests.
- [ ] `npm run build` succeeds; no console errors in the browser.
- [ ] `npm audit` clean (or justified).
- [ ] Docs updated.
- [ ] Role-denial tests cover any new knowledge audience or retrieval behavior.
