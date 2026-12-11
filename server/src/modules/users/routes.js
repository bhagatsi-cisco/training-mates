import { z } from 'zod';
import { parse, HttpError, SlidingLimiter, cleanText } from '../../core/http.js';
import { hashPassword, generateTempPassword } from '../../core/crypto.js';
import { requireUser, requireRole } from '../../core/guards.js';
import { audit } from '../../core/audit.js';
import { listUserSessions, revokeUserSessions } from '../auth/sessions.js';
import { standUp, getChairOf, getPod, addChair, sit, MAX_POD_SLOTS } from '../classroom/service.js';
import {
  ROLES, STATUSES, avatarSchema, createUser, getUserById, getUserByUsername,
  toAdminUser, toProfile, toPublicUser, parsePreferences,
} from './service.js';

const text = (max) => z.string().max(max * 4).transform((s) => cleanText(s).trim()).pipe(z.string().max(max));
const idParam = z.strictObject({ id: z.coerce.number().int().positive() });

const profileSchema = z.strictObject({
  title: text(40),
  bio: text(280),
  github: z.string().trim().regex(/^$|^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/, 'Enter a valid GitHub username'),
  skills: z.array(text(24).pipe(z.string().min(1))).max(12),
}).partial();

const statusSchema = z.strictObject({
  status: z.enum(STATUSES),
  statusText: text(60).default(''),
});

const preferencesSchema = z.strictObject({
  autoRotate: z.boolean().optional(), handshakes: z.boolean().optional(), nameTags: z.boolean().optional(),
  controlsExpanded: z.boolean().optional(), rotationSpeed: z.number().min(0.1).max(4).optional(),
  cameraMode: z.enum(['orbit', 'tpp', 'fpp']).optional(),
})
  .refine((value) => Object.keys(value).length > 0);

const createUserSchema = z.strictObject({
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,32}$/, 'Use 3-32 chars: a-z 0-9 . _ -'),
  displayName: text(60).pipe(z.string().min(1)),
  title: text(40).default(''),
  role: z.enum(ROLES),
  teamId: z.number().int().positive().nullable().default(null),
});

const updateUserSchema = z.strictObject({
  displayName: text(60).pipe(z.string().min(1)),
  title: text(40),
  role: z.enum(ROLES),
  isActive: z.boolean(),
  teamId: z.number().int().positive().nullable(),
}).partial();

const statusLimiter = new SlidingLimiter({ max: 10, windowMs: 60_000 });

export default async function usersRoutes(app) {
  const { db, hub, presence } = app;

  const publish = (userId) => {
    const user = toPublicUser(getUserById(db, userId));
    hub.broadcast({ type: 'user.updated', user });
    return user;
  };

  // ---------- self-service ----------
  app.put('/api/me/preferences', { preHandler: requireUser }, async (req) => {
    const patch = parse(preferencesSchema, req.body);
    const update = db.transaction(() => {
      const preferences = { ...parsePreferences(getUserById(db, req.user.id).preferences), ...patch };
      db.prepare('UPDATE users SET preferences = ? WHERE id = ?').run(JSON.stringify(preferences), req.user.id);
      return preferences;
    });
    const preferences = update();
    return { preferences };
  });

  app.put('/api/me/avatar', { preHandler: requireUser }, async (req) => {
    const avatar = parse(avatarSchema, req.body);
    db.prepare('UPDATE users SET avatar = ? WHERE id = ?').run(JSON.stringify(avatar), req.user.id);
    return { user: publish(req.user.id) };
  });

  app.post('/api/me/onboarding', {
    preHandler: requireUser,
    config: { allowPendingOnboarding: true },
  }, async (req) => {
    const avatar = parse(avatarSchema, req.body?.avatar);
    db.prepare('UPDATE users SET avatar = ?, onboarded = 1 WHERE id = ?').run(JSON.stringify(avatar), req.user.id);
    audit(db, { actorId: req.user.id, action: 'user.onboarded', ip: req.ip });
    return { user: publish(req.user.id) };
  });

  app.put('/api/me/profile', { preHandler: requireUser }, async (req) => {
    const p = parse(profileSchema, req.body);
    const cur = req.user;
    db.prepare('UPDATE users SET title = ?, bio = ?, github = ?, skills = ? WHERE id = ?').run(
      p.title ?? cur.title, p.bio ?? cur.bio, p.github ?? cur.github,
      p.skills ? JSON.stringify([...new Set(p.skills)]) : cur.skills, cur.id);
    publish(cur.id);
    return { profile: toProfile(getUserById(db, cur.id)) };
  });

  app.put('/api/me/status', { preHandler: requireUser }, async (req) => {
    const { status, statusText } = parse(statusSchema, req.body);
    if (!statusLimiter.hit(req.user.id)) throw new HttpError(429, 'slow_down');
    db.prepare('UPDATE users SET status = ?, status_text = ?, status_updated_at = ? WHERE id = ?')
      .run(status, statusText, Date.now(), req.user.id);
    if (status !== req.user.status) presence.set(req.user.id, { spot: null, position: null });
    const user = publish(req.user.id);
    if (status !== req.user.status) hub.broadcast({ type: 'presence.spot', userId: req.user.id, spot: null });
    return { user };
  });

  app.get('/api/me/sessions', { preHandler: requireUser }, async (req) => ({
    sessions: listUserSessions(db, req.user.id).map((s) => ({
      id: s.id,
      current: s.id === req.session.id,
      createdAt: s.created_at,
      lastSeenAt: s.last_seen_at,
      ip: s.ip,
      userAgent: s.user_agent,
    })),
  }));

  app.post('/api/me/sessions/revoke-others', { preHandler: requireUser }, async (req) => {
    revokeUserSessions(db, req.user.id, req.session.id);
    audit(db, { actorId: req.user.id, action: 'auth.revoke_other_sessions', ip: req.ip });
    return { ok: true };
  });

  // ---------- directory ----------
  app.get('/api/users/:id', { preHandler: requireUser }, async (req) => {
    const { id } = parse(idParam, req.params);
    const row = getUserById(db, id);
    if (!row || !row.is_active) throw new HttpError(404, 'user_not_found');
    const profile = toProfile(row);
    if (req.user.role !== 'admin' && req.user.id !== id) delete profile.lastLoginAt;
    return { profile, chair: getChairOf(db, id), online: hub.isOnline(id) };
  });

  // ---------- admin ----------
  const admin = { preHandler: requireRole('admin') };
  const log = (req, action, target, details) =>
    audit(db, { actorId: req.user.id, action, target: target == null ? null : String(target), details, ip: req.ip });
  const loadUser = (id) => {
    const user = getUserById(db, id);
    if (!user) throw new HttpError(404, 'user_not_found');
    return user;
  };
  const unseat = (userId) => {
    const from = standUp(db, userId);
    if (from) hub.broadcast({ type: 'seat.moved', userId, from, to: null, carried: false });
  };
  const assertTeam = (teamId) => {
    if (teamId && !db.prepare('SELECT 1 FROM pods WHERE id = ?').get(teamId)) throw new HttpError(404, 'team_not_found');
  };
  const assignHomeChair = (userId, podId) => {
    let chair = db.prepare('SELECT id, slot FROM chairs WHERE pod_id = ? AND occupant_id IS NULL ORDER BY slot LIMIT 1').get(podId);
    if (!chair) {
      const pod = getPod(db, podId);
      let slot = 0;
      while (slot < pod.capacity && db.prepare('SELECT 1 FROM chairs WHERE pod_id = ? AND slot = ?').get(podId, slot)) slot++;
      if (slot === pod.capacity && slot >= MAX_POD_SLOTS) throw new HttpError(409, 'pod_slot_limit');
      addChair(db, podId, slot);
      chair = db.prepare('SELECT id, slot FROM chairs WHERE pod_id = ? AND slot = ?').get(podId, slot);
    }
    return sit(db, userId, podId, chair.slot);
  };

  app.get('/api/admin/users', admin, async () => {
    const chairs = new Map(db.prepare('SELECT occupant_id, pod_id, slot FROM chairs WHERE occupant_id IS NOT NULL').all()
      .map((c) => [c.occupant_id, { podId: c.pod_id, slot: c.slot }]));
    const online = new Set(hub.onlineIds());
    return {
      users: db.prepare('SELECT * FROM users ORDER BY role, display_name').all().map((u) => ({
        ...toAdminUser(u), chair: chairs.get(u.id) || null, online: online.has(u.id),
      })),
    };
  });

  app.post('/api/admin/users', admin, async (req) => {
    const input = parse(createUserSchema, req.body);
    if (getUserByUsername(db, input.username)) throw new HttpError(409, 'username_taken');
    if (input.role === 'student' && !input.teamId) throw new HttpError(400, 'team_required');
    assertTeam(input.teamId);
    const tempPassword = generateTempPassword();
    const passwordHash = await hashPassword(tempPassword);
    const createAccount = db.transaction(() => {
      const user = createUser(db, { ...input, passwordHash });
      const seat = user.role === 'student' ? assignHomeChair(user.id, input.teamId) : null;
      if (seat) db.prepare('UPDATE users SET home_pod_id = ?, home_slot = ? WHERE id = ?').run(seat.to.podId, seat.to.slot, user.id);
      return { user, seat };
    });
    const { user, seat } = createAccount();
    log(req, 'user.create', user.id, { username: user.username, role: user.role });
    if (seat) hub.broadcast({ type: 'seat.moved', userId: user.id, ...seat });
    hub.broadcast({ type: 'classroom.changed' });
    return { user: toAdminUser(user), tempPassword };
  });

  app.patch('/api/admin/users/:id', admin, async (req) => {
    const { id } = parse(idParam, req.params);
    const patch = parse(updateUserSchema, req.body);
    const user = loadUser(id);
    if (id === req.user.id && ((patch.role && patch.role !== 'admin') || patch.isActive === false)) {
      throw new HttpError(400, 'cannot_demote_or_disable_self');
    }
    assertTeam(patch.teamId);
    const next = {
      display_name: patch.displayName ?? user.display_name,
      title: patch.title ?? user.title,
      role: patch.role ?? user.role,
      is_active: patch.isActive === undefined ? user.is_active : Number(patch.isActive),
      team_id: patch.teamId === undefined ? user.team_id : patch.teamId,
    };
    if (next.role === 'student' && next.is_active && !next.team_id) throw new HttpError(400, 'team_required');
    db.prepare('UPDATE users SET display_name = ?, title = ?, role = ?, is_active = ?, team_id = ? WHERE id = ?')
      .run(next.display_name, next.title, next.role, next.is_active, next.team_id, id);

    if (!next.is_active) unseat(id);
    if (!next.is_active) {
      revokeUserSessions(db, id);
      hub.disconnectUser(id, 4003, 'account_disabled');
    }
    if (next.role !== user.role) hub.updateRole(id, next.role);
    log(req, 'user.update', id, patch);
    hub.broadcast({ type: 'classroom.changed' });
    return { user: toAdminUser(getUserById(db, id)) };
  });

  app.post('/api/admin/users/:id/reset-password', admin, async (req) => {
    const { id } = parse(idParam, req.params);
    loadUser(id);
    const tempPassword = generateTempPassword();
    db.prepare('UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?').run(await hashPassword(tempPassword), id);
    if (id !== req.user.id) {
      revokeUserSessions(db, id);
      hub.disconnectUser(id);
    }
    log(req, 'user.reset_password', id);
    return { tempPassword };
  });

  app.post('/api/admin/users/:id/revoke-sessions', admin, async (req) => {
    const { id } = parse(idParam, req.params);
    loadUser(id);
    if (id === req.user.id) throw new HttpError(400, 'use_logout_for_self');
    revokeUserSessions(db, id);
    hub.disconnectUser(id);
    log(req, 'user.revoke_sessions', id);
    return { ok: true };
  });
}
