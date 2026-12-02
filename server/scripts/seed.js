import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../src/config.js';
import { openDb } from '../src/db/index.js';
import { PODS, MEMBERS, STAFF, usernameFor } from '../src/db/roster.js';
import { hashPassword, generateTempPassword } from '../src/lib/crypto.js';
import { createUser, getUserByUsername } from '../src/services/users.js';
import { revokeUserSessions } from '../src/services/sessions.js';

const config = loadConfig();
const db = openDb(config.databasePath);
const args = process.argv.slice(2);

if (args[0] === '--reset-password') {
  const user = args[1] && getUserByUsername(db, args[1]);
  if (!user) {
    console.error('Usage: npm run seed -- --reset-password <username>  (user not found)');
    process.exit(1);
  }
  const temp = generateTempPassword();
  db.prepare('UPDATE users SET password_hash = ?, must_change_password = 1, is_active = 1 WHERE id = ?').run(await hashPassword(temp), user.id);
  revokeUserSessions(db, user.id);
  console.log(`Temporary password for ${user.username}: ${temp}\n(User must change it on next login.)`);
  process.exit(0);
}

const created = [];

async function ensureUser({ username, displayName, title = '', role }) {
  let candidate = username;
  for (let n = 2; ; n++) {
    const existing = getUserByUsername(db, candidate);
    if (!existing) break;
    if (existing.display_name === displayName) return existing;
    candidate = `${username}${n}`;
  }
  const temp = generateTempPassword();
  const user = createUser(db, { username: candidate, displayName, title, role, passwordHash: await hashPassword(temp) });
  created.push({ username: candidate, displayName, role, temp });
  return user;
}

const podIds = {};
PODS.forEach((p, i) => {
  db.prepare(`INSERT INTO pods (slug, name, topic, color, pos_x, pos_z, capacity, sort_order)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(slug) DO NOTHING`)
    .run(p.slug, p.name, p.topic, p.color, p.x, p.z, p.capacity, i);
  podIds[p.slug] = db.prepare('SELECT id FROM pods WHERE slug = ?').pluck().get(p.slug);
});

for (const s of STAFF) await ensureUser({ username: s.username, displayName: s.name, title: s.title, role: s.role });

for (const [slug, members] of Object.entries(MEMBERS)) {
  const podId = podIds[slug];
  const capacity = db.prepare('SELECT capacity FROM pods WHERE id = ?').pluck().get(podId);
  for (const m of members) {
    const { name, title = '' } = typeof m === 'string' ? { name: m } : m;
    const user = await ensureUser({ username: usernameFor(name), displayName: name, title, role: 'student' });
    if (db.prepare('SELECT 1 FROM seats WHERE user_id = ?').get(user.id)) continue;
    const taken = new Set(db.prepare('SELECT seat_index FROM seats WHERE pod_id = ?').pluck().all(podId));
    const free = [...Array(capacity).keys()].find((i) => !taken.has(i));
    if (free === undefined) {
      console.warn(`No free seat in ${slug} for ${name}; left unseated.`);
      continue;
    }
    db.prepare('INSERT INTO seats (user_id, pod_id, seat_index, updated_at) VALUES (?, ?, ?, ?)').run(user.id, podId, free, Date.now());
  }
}

if (created.length) {
  fs.mkdirSync(config.dataDir, { recursive: true, mode: 0o700 });
  const file = path.join(config.dataDir, `initial-credentials-${Date.now()}.csv`);
  const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const csv = ['username,display_name,role,temporary_password', ...created.map((c) => [c.username, c.displayName, c.role, c.temp].map(q).join(','))].join('\n');
  fs.writeFileSync(file, csv + '\n', { mode: 0o600, flag: 'wx' });
  console.log(`Created ${created.length} accounts. Temporary passwords written to:\n  ${file}\n` +
    'Share each password privately; users must change it on first login. Delete the file afterwards.');
} else {
  console.log('Seed complete: nothing new to create.');
}
db.close();
