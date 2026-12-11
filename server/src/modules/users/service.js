import { z } from 'zod';
import { randomInt } from 'node:crypto';

export const ROLES = ['admin', 'instructor', 'student'];
export const STAFF_ROLES = new Set(['admin', 'instructor']);
export const isStaff = (user) => STAFF_ROLES.has(user.role);

/** Work statuses. `break`/`lunch` send the avatar to the lounge, `outside` walks it out the gate. */
export const STATUSES = ['available', 'focus', 'meeting', 'pairing', 'debugging', 'shipping', 'learning', 'break', 'lunch', 'outside'];

export const DEFAULT_AVATAR = {
  body: 'male', skin: 0, hair: 0, hairStyle: 0, shirt: 0, outfit: 0, pants: 0, shoes: 0, fit: 1, glasses: false, headphones: false, beard: false,
};

export const avatarSchema = z.strictObject({
  body: z.enum(['male', 'female']),
  skin: z.number().int().min(0).max(5),
  hair: z.number().int().min(0).max(6),
  hairStyle: z.number().int().min(0).max(7),
  shirt: z.number().int().min(0).max(10),
  outfit: z.number().int().min(0).max(7),
  pants: z.number().int().min(0).max(4),
  shoes: z.number().int().min(0).max(4).default(0),
  fit: z.number().int().min(0).max(2).default(1),
  glasses: z.boolean(),
  headphones: z.boolean(),
  beard: z.boolean(),
});

export function randomAvatar(body = randomInt(2) ? 'female' : 'male') {
  return {
    body,
    skin: randomInt(6),
    hair: randomInt(7),
    hairStyle: randomInt(4),
    shirt: randomInt(11),
    outfit: randomInt(3),
    pants: randomInt(5),
    shoes: 0,
    fit: 1,
    glasses: randomInt(10) < 3,
    headphones: randomInt(10) < 2,
    beard: body === 'male' && randomInt(10) < 3,
  };
}

function parseJson(json, fallback) {
  try {
    return JSON.parse(json);
  } catch {
    return fallback;
  }
}

/** Older rows may miss newer avatar fields; merge onto defaults and validate. */
export function parseAvatar(json) {
  const r = avatarSchema.safeParse({ ...DEFAULT_AVATAR, ...parseJson(json, {}) });
  return r.success ? r.data : { ...DEFAULT_AVATAR };
}

export function parseSkills(json) {
  const v = parseJson(json, []);
  return Array.isArray(v) ? v.filter((s) => typeof s === 'string').slice(0, 12) : [];
}

export function toPublicUser(row) {
  return {
    id: row.id,
    displayName: row.display_name,
    title: row.title,
    role: row.role,
    avatar: parseAvatar(row.avatar),
    status: row.status,
    statusText: row.status_text,
    teamId: row.team_id,
  };
}

export function toProfile(row) {
  return {
    ...toPublicUser(row),
    bio: row.bio,
    skills: parseSkills(row.skills),
    github: row.github,
    statusUpdatedAt: row.status_updated_at,
    lastLoginAt: row.last_login_at,
  };
}

export function toMe(row) {
  return {
    ...toProfile(row),
    username: row.username,
    mustChangePassword: Boolean(row.must_change_password),
    onboarded: Boolean(row.onboarded),
    preferences: parsePreferences(row.preferences),
  };
}

export function parsePreferences(json) {
  const parsed = parseJson(json, {});
  const preferences = {};
  if (typeof parsed?.autoRotate === 'boolean') preferences.autoRotate = parsed.autoRotate;
  if (typeof parsed?.handshakes === 'boolean') preferences.handshakes = parsed.handshakes;
  if (typeof parsed?.nameTags === 'boolean') preferences.nameTags = parsed.nameTags;
  if (typeof parsed?.controlsExpanded === 'boolean') preferences.controlsExpanded = parsed.controlsExpanded;
  if (['orbit', 'tpp', 'fpp'].includes(parsed?.cameraMode)) preferences.cameraMode = parsed.cameraMode;
  if (typeof parsed?.rotationSpeed === 'number' && parsed.rotationSpeed >= 0.1 && parsed.rotationSpeed <= 4) preferences.rotationSpeed = parsed.rotationSpeed;
  return preferences;
}

export function toAdminUser(row) {
  return {
    ...toMe(row),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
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

export function createUser(db, { username, displayName, title = '', role, passwordHash, avatar = randomAvatar(), teamId = null }) {
  const info = db
    .prepare(`INSERT INTO users (username, display_name, title, role, password_hash, must_change_password, avatar, team_id, created_at)
              VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`)
    .run(username, displayName, title, role, passwordHash, JSON.stringify(avatar), teamId, Date.now());
  return getUserById(db, info.lastInsertRowid);
}
