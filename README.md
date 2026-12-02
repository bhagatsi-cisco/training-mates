# Training-Mates

A real-time 3D virtual classroom: a 360° room with three front screens, an instructor desk and round team tables where every engineer has a chair and a laptop. Students sign in to their own profile, chat (everyone / their table / 1-to-1), and can get up and walk to any free chair. Admins run everything from a separate dashboard.

## Architecture

```
web/      Vite multi-page app (vanilla JS + three.js)
  index.html       sign-in + first-login password change
  classroom.html   3D classroom, chat drawer, live activity
  admin.html       admin console
server/   Fastify 5 API + WebSocket push + static hosting (SQLite via better-sqlite3)
  src/routes       auth · classroom/chat · admin · realtime · pages
  src/services     domain logic (users, sessions, seats, chat, settings, audit)
  src/realtime     WebSocket hub (presence + fan-out)
  src/db           versioned SQL migrations + initial roster
  test/            security/authorization tests (node --test)
```

All writes go through REST (validated, CSRF-protected, rate-limited); the WebSocket is server→client push only. New features (team quizzes, polls, breakout rooms…) plug in as a new `routes/*.js` + `services/*.js` pair, a migration in `db/migrations`, a feature flag in `services/settings.js`, and a WS event type.

## Run locally

```bash
npm run install:all          # installs server + web deps
npm run seed                 # creates DB, tables, 33 students + admin + instructor
npm run build                # builds the web client
npm start                    # http://localhost:8080
```

`npm run seed` writes one-time passwords to `server/data/initial-credentials-*.csv` (file mode 600). Share each password privately, then delete the file. Everyone must set their own password at first sign-in.

Development with hot reload: `npm run dev:server` and `npm run dev:web` (open http://localhost:5173).

Locked out? `npm run seed -- --reset-password <username>` prints a new one-time password.

Tests: `npm test`.

## Deploy

```bash
APP_ORIGIN=https://training-mates.example.com docker compose up -d --build
docker compose exec training-mates node scripts/seed.js     # first time only
docker compose exec training-mates cat /data/initial-credentials-<timestamp>.csv
```

Put a TLS-terminating proxy (Caddy, Nginx, a cloud load balancer) in front; WebSockets must be allowed on `/ws`. The SQLite DB lives on the `/data` volume — back it up. Runs as a single instance (presence and rate limits are in-memory); move those to Redis before scaling horizontally.

## Security model

- **Auth**: scrypt password hashes; opaque random session tokens stored hashed server-side; cookie is `HttpOnly`, `SameSite=Strict`, `Secure` + `__Host-` prefix in production; 12h idle / 7d absolute expiry; sessions revoked on password change/reset/disable.
- **First login**: admin-issued one-time passwords; app is unusable until the user sets a new password (10+ chars, letters and digits, not containing the username).
- **Brute force**: per-IP login rate limit + per-username lockout (5 failures / 15 min); constant-time responses for unknown users.
- **CSRF**: per-session token required in `X-CSRF-Token` for every state-changing request + allow-listed `Origin`; WebSocket upgrades require an allow-listed `Origin` and a valid session.
- **Authorization**: role checks server-side on every route (student / instructor / admin); table chat readable only by people seated at that table; DMs only by the two participants (admins cannot read DMs); students can only move themselves into free seats.
- **Input/output**: strict zod schemas (unknown fields rejected), length limits, control/bidi characters stripped; the UI never uses `innerHTML`, so chat content can't inject markup.
- **Headers**: strict CSP (`script-src 'self'`, no inline scripts, `frame-ancestors 'none'`), HSTS in production, `nosniff`, same-origin referrer.
- **Audit**: sign-ins, failures, admin actions and seat moves are logged and visible in the admin console.
