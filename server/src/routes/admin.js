import { z } from 'zod';
import { parse, HttpError } from '../lib/http.js';
import { hashPassword, generateTempPassword } from '../lib/crypto.js';
import { requireRole } from '../plugins/guards.js';
import { ROLES, createUser, getUserById, getUserByUsername, toAdminUser } from '../services/users.js';
import { revokeUserSessions } from '../services/sessions.js';
import { getSettings, updateSettings, settingsPatchSchema } from '../services/settings.js';
import { listPods, listSeats, moveSeat, getSeat, getPod } from '../services/classroom.js';
import { messagesToday, toMessage } from '../services/chat.js';
import { audit } from '../services/audit.js';

const idParam = z.strictObject({ id: z.coerce.number().int().positive() });

const createUserSchema = z.strictObject({
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,32}$/, 'Use 3-32 chars: a-z 0-9 . _ -'),
  displayName: z.string().trim().min(1).max(60),
  title: z.string().trim().max(40).default(''),
  role: z.enum(ROLES),
});

const updateUserSchema = z.strictObject({
  displayName: z.string().trim().min(1).max(60),
  title: z.string().trim().max(40),
  role: z.enum(ROLES),
  isActive: z.boolean(),
}).partial();

const seatAssignSchema = z.strictObject({
  userId: z.number().int().positive(),
  podId: z.number().int().positive().nullable(),
  seatIndex: z.number().int().min(0).max(11).optional(),
});

const podPatchSchema = z.strictObject({
  name: z.string().trim().min(1).max(40),
  topic: z.string().trim().max(60),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
}).partial();

const listQuery = z.strictObject({
  channel: z.enum(['global', 'pod']).optional(),
  before: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export default async function adminRoutes(app) {
  const { db, hub } = app;
  app.addHook('preHandler', requireRole('admin'));

  const log = (req, action, target, details) =>
    audit(db, { actorId: req.user.id, action, target: target == null ? null : String(target), details, ip: req.ip });

  function loadUser(id) {
    const user = getUserById(db, id);
    if (!user) throw new HttpError(404, 'user_not_found');
    return user;
  }

  function unseat(userId) {
    const { from } = moveSeat(db, userId, null);
    if (from) hub.broadcast({ type: 'seat.moved', userId, from, to: null });
  }

  app.get('/api/admin/overview', async () => {
    const count = (sql) => db.prepare(sql).pluck().get();
    return {
      users: count('SELECT COUNT(*) FROM users'),
      activeUsers: count('SELECT COUNT(*) FROM users WHERE is_active = 1'),
      pendingPasswordChange: count('SELECT COUNT(*) FROM users WHERE is_active = 1 AND must_change_password = 1'),
      seated: listSeats(db).length,
      seats: count('SELECT COALESCE(SUM(capacity), 0) FROM pods'),
      online: hub.onlineIds().length,
      messagesToday: messagesToday(db),
    };
  });

  app.get('/api/admin/users', async () => {
    const seats = new Map(db.prepare('SELECT user_id, pod_id, seat_index FROM seats').all().map((s) => [s.user_id, { podId: s.pod_id, seatIndex: s.seat_index }]));
    const online = new Set(hub.onlineIds());
    return {
      users: db.prepare('SELECT * FROM users ORDER BY role, display_name').all().map((u) => ({
        ...toAdminUser(u),
        seat: seats.get(u.id) || null,
        online: online.has(u.id),
      })),
    };
  });

  app.post('/api/admin/users', async (req) => {
    const input = parse(createUserSchema, req.body);
    if (getUserByUsername(db, input.username)) throw new HttpError(409, 'username_taken');
    const tempPassword = generateTempPassword();
    const user = createUser(db, { ...input, passwordHash: await hashPassword(tempPassword) });
    log(req, 'user.create', user.id, { username: user.username, role: user.role });
    hub.broadcast({ type: 'classroom.changed' });
    return { user: toAdminUser(user), tempPassword };
  });

  app.patch('/api/admin/users/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    const patch = parse(updateUserSchema, req.body);
    const user = loadUser(id);
    if (id === req.user.id && (patch.role && patch.role !== 'admin' || patch.isActive === false)) {
      throw new HttpError(400, 'cannot_demote_or_disable_self');
    }
    const next = {
      display_name: patch.displayName ?? user.display_name,
      title: patch.title ?? user.title,
      role: patch.role ?? user.role,
      is_active: patch.isActive === undefined ? user.is_active : Number(patch.isActive),
    };
    db.prepare('UPDATE users SET display_name = ?, title = ?, role = ?, is_active = ? WHERE id = ?')
      .run(next.display_name, next.title, next.role, next.is_active, id);

    if (!next.is_active || next.role !== 'student') unseat(id);
    if (!next.is_active) {
      revokeUserSessions(db, id);
      hub.disconnectUser(id, 4003, 'account_disabled');
    }
    if (next.role !== user.role) hub.updateRole(id, next.role);
    log(req, 'user.update', id, patch);
    const updated = getUserById(db, id);
    hub.broadcast({ type: 'classroom.changed' });
    return { user: toAdminUser(updated) };
  });

  app.post('/api/admin/users/:id/reset-password', async (req) => {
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

  app.post('/api/admin/users/:id/revoke-sessions', async (req) => {
    const { id } = parse(idParam, req.params);
    loadUser(id);
    if (id === req.user.id) throw new HttpError(400, 'use_logout_for_self');
    revokeUserSessions(db, id);
    hub.disconnectUser(id);
    log(req, 'user.revoke_sessions', id);
    return { ok: true };
  });

  app.put('/api/admin/seats', async (req) => {
    const { userId, podId, seatIndex } = parse(seatAssignSchema, req.body);
    const user = loadUser(userId);
    if (podId !== null) {
      if (user.role !== 'student' || !user.is_active) throw new HttpError(400, 'only_active_students_take_seats');
      if (seatIndex === undefined) throw new HttpError(400, 'seat_index_required');
    }
    const { from, to } = moveSeat(db, userId, podId, seatIndex ?? 0);
    hub.broadcast({ type: 'seat.moved', userId, from, to });
    log(req, 'seat.assign', userId, { from, to });
    return { from, to, seat: getSeat(db, userId) };
  });

  app.get('/api/admin/pods', async () => ({ pods: listPods(db), seats: listSeats(db) }));

  app.patch('/api/admin/pods/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    const patch = parse(podPatchSchema, req.body);
    const pod = getPod(db, id);
    if (!pod) throw new HttpError(404, 'pod_not_found');
    db.prepare('UPDATE pods SET name = ?, topic = ?, color = ? WHERE id = ?')
      .run(patch.name ?? pod.name, patch.topic ?? pod.topic, (patch.color ?? pod.color).toLowerCase(), id);
    log(req, 'pod.update', id, patch);
    hub.broadcast({ type: 'classroom.changed' });
    return { pod: getPod(db, id) };
  });

  app.get('/api/admin/settings', async () => ({ settings: getSettings(db) }));

  app.patch('/api/admin/settings', async (req) => {
    const patch = parse(settingsPatchSchema, req.body);
    const settings = updateSettings(db, patch);
    log(req, 'settings.update', null, patch);
    hub.broadcast({ type: 'settings.updated', settings });
    return { settings };
  });

  app.get('/api/admin/messages', async (req) => {
    const q = parse(listQuery, req.query);
    const rows = db.prepare(`SELECT m.*, s.display_name AS sender_name, r.display_name AS recipient_name, p.name AS pod_name
                             FROM messages m
                             JOIN users s ON s.id = m.sender_id
                             LEFT JOIN users r ON r.id = m.recipient_id
                             LEFT JOIN pods p ON p.id = m.pod_id
                             WHERE m.channel != 'dm' AND (? IS NULL OR m.channel = ?) AND m.id < ?
                             ORDER BY m.id DESC LIMIT ?`)
      .all(q.channel ?? null, q.channel ?? null, q.before ?? Number.MAX_SAFE_INTEGER, q.limit);
    return {
      messages: rows.map((r) => ({
        ...toMessage(r),
        body: r.body,
        senderName: r.sender_name,
        recipientName: r.recipient_name,
        podName: r.pod_name,
      })),
    };
  });

  app.delete('/api/admin/messages/:id', async (req) => {
    const { id } = parse(idParam, req.params);
    // Direct messages are private between participants and are not moderated by admins.
    const info = db.prepare("UPDATE messages SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL AND channel != 'dm'").run(Date.now(), id);
    if (!info.changes) throw new HttpError(404, 'message_not_found');
    log(req, 'message.delete', id);
    hub.broadcast({ type: 'chat.deleted', id });
    return { ok: true };
  });

  app.get('/api/admin/audit', async (req) => {
    const q = parse(listQuery.omit({ channel: true }), req.query);
    const rows = db.prepare(`SELECT a.*, u.display_name AS actor_name FROM audit_log a
                             LEFT JOIN users u ON u.id = a.actor_id
                             WHERE a.id < ? ORDER BY a.id DESC LIMIT ?`)
      .all(q.before ?? Number.MAX_SAFE_INTEGER, q.limit);
    return {
      entries: rows.map((r) => ({
        id: r.id,
        actorId: r.actor_id,
        actorName: r.actor_name,
        action: r.action,
        target: r.target,
        details: r.details,
        ip: r.ip,
        createdAt: r.created_at,
      })),
    };
  });
}
