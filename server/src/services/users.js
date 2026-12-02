import { z } from 'zod';
import { randomInt } from 'node:crypto';

export const ROLES = ['admin', 'instructor', 'student'];

export const avatarSchema = z.strictObject({
  skin: z.number().int().min(0).max(5),
  hair: z.number().int().min(0).max(6),
  shirt: z.number().int().min(0).max(10),
  hairStyle: z.number().int().min(0).max(2),
  glasses: z.boolean(),
  headphones: z.boolean(),
});

export function randomAvatar() {
  return {
    skin: randomInt(6),
    hair: randomInt(7),
    shirt: randomInt(11),
    hairStyle: randomInt(3),
    glasses: randomInt(10) < 3,
    headphones: randomInt(10) < 2,
  };
}

function parseAvatar(json) {
  try {
    const r = avatarSchema.safeParse(JSON.parse(json));
    return r.success ? r.data : randomAvatar();
  } catch {
    return randomAvatar();
  }
}

export function toPublicUser(row) {
  return {
    id: row.id,
    displayName: row.display_name,
    title: row.title,
    role: row.role,
    avatar: parseAvatar(row.avatar),
  };
}

export function toMe(row) {
  return {
    ...toPublicUser(row),
    username: row.username,
    mustChangePassword: Boolean(row.must_change_password),
  };
}

export function toAdminUser(row) {
  return {
    ...toMe(row),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
  };
}

export function getUserById(db, id) {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
}

export function getUserByUsername(db, username) {
  return db.prepare('SELECT * FROM users WHERE username = ?').get(username);
}

export function listActiveUsers(db) {
  return db.prepare('SELECT * FROM users WHERE is_active = 1 ORDER BY display_name').all();
}

export function createUser(db, { username, displayName, title = '', role, passwordHash, avatar = randomAvatar() }) {
  const info = db
    .prepare(`INSERT INTO users (username, display_name, title, role, password_hash, must_change_password, avatar, created_at)
              VALUES (?, ?, ?, ?, ?, 1, ?, ?)`)
    .run(username, displayName, title, role, passwordHash, JSON.stringify(avatar), Date.now());
  return getUserById(db, info.lastInsertRowid);
}
