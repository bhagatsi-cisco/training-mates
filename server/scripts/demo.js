import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/core/config.js';
import { openDb } from '../src/core/db/index.js';
import { hashPassword } from '../src/core/crypto.js';
import { buildApp } from '../src/app.js';
import { createUser } from '../src/modules/users/service.js';
import { sit } from '../src/modules/classroom/service.js';

if (process.env.NODE_ENV === 'production') {
  throw new Error('The public-credential demo launcher is disabled in production.');
}

const port = Number(process.env.TRAINING_MATES_DEMO_PORT || 8081);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('TRAINING_MATES_DEMO_PORT must be between 1024 and 65535.');

const demoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'training-mates-demo-'));
const databasePath = path.join(demoDir, 'training-mates.db');
const config = loadConfig({
  ...process.env,
  NODE_ENV: 'development',
  HOST: '127.0.0.1',
  PORT: String(port),
  APP_ORIGIN: `http://localhost:${port}`,
  DATABASE_PATH: databasePath,
  LOG_LEVEL: 'warn',
});
const db = openDb(databasePath);
const now = Date.now();
const demoPassword = {
  admin: 'TrainingMates-Admin-Demo-2026!',
  member: 'TrainingMates-Member-Demo-2026!',
};
let app;

try {
  const companyId = db.prepare(`INSERT INTO org_units (name, kind, color, created_at)
    VALUES ('Demo Company', 'company', '#25786f', ?)`).run(now).lastInsertRowid;
  const podId = db.prepare(`INSERT INTO pods (slug, name, topic, color, pos_x, pos_z, capacity, sort_order, chair_slots, unit_id)
    VALUES ('demo-team', 'Demo Team', 'Product collaboration', '#25786f', 0, 0, 8, 0, 8, ?)`).run(companyId).lastInsertRowid;
  const addChair = db.prepare('INSERT INTO chairs (pod_id, slot, updated_at) VALUES (?, ?, ?)');
  for (let slot = 0; slot < 8; slot++) addChair.run(podId, slot, now);

  const admin = createUser(db, {
    username: 'demo.admin', displayName: 'Demo Admin', title: 'Workspace administrator', role: 'admin',
    passwordHash: await hashPassword(demoPassword.admin),
  });
  const member = createUser(db, {
    username: 'demo.member', displayName: 'Demo Member', title: 'Product team', role: 'student', teamId: podId,
    passwordHash: await hashPassword(demoPassword.member),
  });
  const seat = sit(db, member.id, podId, 0);
  db.prepare('UPDATE users SET home_pod_id = ?, home_slot = ? WHERE id = ?').run(seat.to.podId, seat.to.slot, member.id);
  db.prepare(`INSERT INTO notices (kind, title, body, author_id, pinned, created_at, updated_at)
    VALUES ('announcement', 'Demo room', 'Use Team tools, Tasks, chat and the common area to explore the workspace.', ?, 1, ?, ?)`).run(admin.id, now, now);
  db.prepare(`INSERT INTO tasks (title, description, status, priority, assignee_id, pod_id, created_by, created_at, updated_at)
    VALUES ('Explore the workspace', 'Try a room view, ask Mate a question, then open the common area.', 'todo', 'medium', ?, ?, ?, ?, ?)`).run(member.id, podId, admin.id, now, now);

  app = await buildApp({ db, config });
  await app.listen({ port: config.port, host: config.host });
  process.stdout.write(`Training-Mates isolated demo: http://localhost:${port}\n`
    + `Admin: demo.admin / ${demoPassword.admin}\n`
    + `Member: demo.member / ${demoPassword.member}\n`
    + 'This temporary database is local-only and is removed when the demo server stops.\n');
} catch (error) {
  if (app) await app.close();
  if (db.open) db.close();
  fs.rmSync(demoDir, { recursive: true, force: true });
  throw error;
}

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  process.stdout.write(`\nStopping isolated demo (${signal}); removing temporary data.\n`);
  await app.close();
  if (db.open) db.close();
  fs.rmSync(demoDir, { recursive: true, force: true });
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));