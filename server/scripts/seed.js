import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../src/core/config.js';
import { openDb } from '../src/core/db/index.js';
import { hashPassword, generateTempPassword } from '../src/core/crypto.js';
import { createUser, getUserByUsername, randomAvatar } from '../src/modules/users/service.js';
import { revokeUserSessions } from '../src/modules/auth/sessions.js';
import { createNotice } from '../src/modules/notices/service.js';
import { ORG, PODS, MEMBERS, STAFF, STARTER_TASKS, SYSTEM_NOTICES, usernameFor } from '../seed/roster.js';

const config = loadConfig();
const db = openDb(config.databasePath);
const args = process.argv.slice(2);
const now = Date.now();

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

async function ensureUser({ username, displayName, title = '', role, teamId = null, body }) {
  let candidate = username;
  for (let n = 2; ; n++) {
    const existing = getUserByUsername(db, candidate);
    if (!existing) break;
    if (existing.display_name === displayName) return existing;
    candidate = `${username}${n}`;
  }
  const temp = generateTempPassword();
  const user = createUser(db, {
    username: candidate, displayName, title, role, teamId, avatar: randomAvatar(body), passwordHash: await hashPassword(temp),
  });
  created.push({ username: candidate, displayName, role, temp });
  return user;
}

const unitId = (name) => db.prepare('SELECT id FROM org_units WHERE name = ?').pluck().get(name);

// ---- staff ----
const staff = {};
for (const s of STAFF) staff[s.role] = await ensureUser({ username: s.username, displayName: s.name, title: s.title, role: s.role, body: s.body });

// ---- org units ----
if (!unitId(ORG.company.name)) {
  db.prepare('INSERT INTO org_units (name, kind, lead_user_id, color, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(ORG.company.name, ORG.company.kind, staff.instructor.id, ORG.company.color, now);
}
if (!unitId(ORG.department.name)) {
  db.prepare('INSERT INTO org_units (name, kind, parent_id, lead_user_id, color, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(ORG.department.name, ORG.department.kind, unitId(ORG.company.name), staff.instructor.id, ORG.department.color, now);
}
const deptId = unitId(ORG.department.name);

// ---- pods (teams) and their chairs ----
const podIds = {};
PODS.forEach((p, i) => {
  db.prepare(`INSERT INTO pods (slug, name, topic, color, pos_x, pos_z, capacity, chair_slots, sort_order, unit_id)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(slug) DO NOTHING`)
    .run(p.slug, p.name, p.topic, p.color, p.x, p.z, Math.min(p.chairSlots, 12), p.chairSlots, i, deptId);
  podIds[p.slug] = db.prepare('SELECT id FROM pods WHERE slug = ?').pluck().get(p.slug);
  const memberCount = MEMBERS[p.slug]?.length ?? 0;
  const chairCount = Math.max(p.chairs, memberCount);
  const chairSlots = Math.max(p.chairSlots, chairCount);
  db.prepare('UPDATE pods SET chair_slots = MAX(chair_slots, ?) WHERE id = ?').run(chairSlots, podIds[p.slug]);
  const ins = db.prepare('INSERT OR IGNORE INTO chairs (pod_id, slot, updated_at) VALUES (?, ?, ?)');
  const desiredSlots = [...new Set(Array.from({ length: chairCount }, (_, index) => Math.floor(index * chairSlots / chairCount)))];
  const slots = [...desiredSlots, ...Array.from({ length: chairSlots }, (_, slot) => slot).filter((slot) => !desiredSlots.includes(slot))];
  let existing = db.prepare('SELECT COUNT(*) FROM chairs WHERE pod_id = ?').pluck().get(podIds[p.slug]);
  for (const slot of slots) {
    if (existing >= chairCount) break;
    existing += ins.run(podIds[p.slug], slot, now).changes;
  }
  if (existing < chairCount) throw new Error(`Not enough chair slots for ${p.slug}`);
});

// ---- students: assign home teams and ensure the initial roster has chairs ----
for (const [slug, members] of Object.entries(MEMBERS)) {
  for (const m of members) {
    const { name, title = '' } = typeof m === 'string' ? { name: m } : m;
    const user = await ensureUser({ username: usernameFor(name), displayName: name, title, role: 'student', teamId: podIds[slug] });
    const existingChair = db.prepare('SELECT pod_id, slot FROM chairs WHERE occupant_id = ?').get(user.id);
    if (existingChair) {
      db.prepare('UPDATE users SET home_pod_id = ?, home_slot = ? WHERE id = ? AND home_pod_id IS NULL')
        .run(existingChair.pod_id, existingChair.slot, user.id);
      continue;
    }
    const chair = db.prepare('SELECT id FROM chairs WHERE pod_id = ? AND occupant_id IS NULL ORDER BY slot LIMIT 1').get(podIds[slug]);
    if (!chair) throw new Error(`No chair available for ${name} in ${slug}`);
    db.prepare('UPDATE chairs SET occupant_id = ?, updated_at = ? WHERE id = ?').run(user.id, now, chair.id);
    const assigned = db.prepare('SELECT pod_id, slot FROM chairs WHERE id = ?').get(chair.id);
    db.prepare('UPDATE users SET home_pod_id = ?, home_slot = ? WHERE id = ? AND home_pod_id IS NULL')
      .run(assigned.pod_id, assigned.slot, user.id);
  }
}

// ---- notice board & starter tasks (first run only) ----
if (!db.prepare('SELECT 1 FROM notices').get()) {
  SYSTEM_NOTICES.forEach((n) => createNotice(db, { kind: 'system', title: n.title, body: n.body, pinned: true }));
}
if (!db.prepare('SELECT 1 FROM tasks').get()) {
  const ins = db.prepare(`INSERT INTO tasks (title, status, priority, pod_id, created_by, created_at, updated_at)
                          VALUES (?, 'todo', ?, ?, ?, ?, ?)`);
  for (const [slug, titles] of Object.entries(STARTER_TASKS)) {
    titles.forEach((t, i) => ins.run(t, i === 0 ? 'high' : 'medium', podIds[slug], staff.instructor.id, now, now));
  }
}

if (created.length) {
  fs.mkdirSync(config.dataDir, { recursive: true, mode: 0o700 });
  const file = path.join(config.dataDir, `initial-credentials-${now}.csv`);
  const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const csv = ['username,display_name,role,temporary_password', ...created.map((c) => [c.username, c.displayName, c.role, c.temp].map(q).join(','))].join('\n');
  fs.writeFileSync(file, `${csv}\n`, { mode: 0o600, flag: 'wx' });
  console.log(`Created ${created.length} accounts. Temporary passwords written to:\n  ${file}\n`
    + 'Share each password privately; users must change it on first login. Delete the file afterwards.');
} else {
  console.log('Seed complete: nothing new to create.');
}
db.close();
