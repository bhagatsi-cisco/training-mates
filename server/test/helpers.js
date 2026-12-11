import assert from 'node:assert/strict';
import { loadConfig } from '../src/core/config.js';
import { openDb } from '../src/core/db/index.js';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/core/crypto.js';
import { createUser } from '../src/modules/users/service.js';

export const ORIGIN = 'http://localhost:5173';
export const PW = 'Correct-horse-42';

/** Isolated in-memory app per test file, with helpers for authenticated calls. */
export async function setup() {
  const config = { ...loadConfig({}), webDist: '/nonexistent', loginRateMax: 1000 };
  const db = openDb(':memory:');
  const app = await buildApp({ db, config, logger: false });
  const hash = await hashPassword(PW);

  const ctx = {
    app, db, config,
    seedUser(username, role, { mustChange = false, teamId = null } = {}) {
      const u = createUser(db, { username, displayName: username.toUpperCase(), role, passwordHash: hash, teamId });
      if (!mustChange) db.prepare('UPDATE users SET must_change_password = 0, onboarded = 1 WHERE id = ?').run(u.id);
      return u;
    },
    pod(slug, { chairs = 3, capacity = 4 } = {}) {
      const id = db.prepare('INSERT INTO pods (slug, name, color, pos_x, pos_z, capacity, chair_slots) VALUES (?, ?, ?, 0, 0, ?, ?)')
        .run(slug, `Pod ${slug}`, '#ffffff', capacity, capacity).lastInsertRowid;
      for (let s = 0; s < chairs; s++) db.prepare('INSERT INTO chairs (pod_id, slot, updated_at) VALUES (?, ?, 0)').run(id, s);
      return id;
    },
    seat(userId, podId, slot) {
      db.prepare('UPDATE chairs SET occupant_id = ? WHERE pod_id = ? AND slot = ?').run(userId, podId, slot);
    },
    async login(username, password = PW) {
      const res = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { origin: ORIGIN }, payload: { username, password } });
      if (res.statusCode !== 200) return { res };
      const c = res.cookies.find((x) => x.name === config.cookieName);
      return { res, cookie: `${c.name}=${c.value}`, csrf: res.json().csrfToken, user: res.json().user };
    },
    async as(username) {
      const s = await ctx.login(username);
      assert.equal(s.res.statusCode, 200, `login ${username}`);
      return s;
    },
    call(s, method, url, payload, extra = {}) {
      return app.inject({ method, url, payload, headers: { origin: ORIGIN, cookie: s.cookie, 'x-csrf-token': s.csrf, ...extra } });
    },
    async close() {
      await app.close();
      db.close();
    },
  };
  return ctx;
}
