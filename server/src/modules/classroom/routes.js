import { z } from 'zod';
import { parse, HttpError, SlidingLimiter } from '../../core/http.js';
import { requireUser, requireRole } from '../../core/guards.js';
import { audit } from '../../core/audit.js';
import { listPods, listChairs, sit, carry, standUp, addChair, removeChair, getPod, MAX_POD_SLOTS } from './service.js';
import { listActiveUsers, toMe, toPublicUser, getUserById } from '../users/service.js';
import { getSettings, settingsForUser } from '../settings/service.js';
import { messagesToday } from '../chat/service.js';

const seatSchema = z.strictObject({
  podId: z.number().int().positive(),
  slot: z.number().int().min(0).max(MAX_POD_SLOTS - 1),
  carry: z.boolean().default(false),
});

const adminSeatSchema = z.strictObject({
  userId: z.number().int().positive(),
  podId: z.number().int().positive().nullable(),
  slot: z.number().int().min(0).max(MAX_POD_SLOTS - 1).optional(),
});

const podPatchSchema = z.strictObject({
  name: z.string().trim().min(1).max(40),
  topic: z.string().trim().max(60),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  unitId: z.number().int().positive().nullable(),
  leadUserId: z.number().int().positive().nullable(),
}).partial();

const idParam = z.strictObject({ id: z.coerce.number().int().positive() });
const chairSchema = z.strictObject({ slot: z.number().int().min(0).max(MAX_POD_SLOTS - 1) });

const seatLimiter = new SlidingLimiter({ max: 4, windowMs: 4_000 });

export default async function classroomRoutes(app) {
  const { db, hub, presence } = app;

  app.get('/api/classroom', {
    preHandler: requireUser,
    config: { allowPendingOnboarding: true },
  }, async (req) => ({
    me: toMe(req.user),
    settings: settingsForUser(getSettings(db), req.user),
    pods: listPods(db),
    chairs: listChairs(db),
    users: listActiveUsers(db).map(toPublicUser),
    online: hub.onlineIds(),
    presence: presence.snapshot().map((entry) => req.user.role === 'admin'
      ? entry : { userId: entry.userId, spot: entry.spot, look: entry.look, position: entry.position }),
    stats: req.user.role === 'admin' ? { messagesToday: messagesToday(db) } : {},
  }));

  app.get('/api/pods/:id/summary', { preHandler: requireUser }, async (req) => {
    const { id } = parse(idParam, req.params);
    const pod = getPod(db, id);
    if (!pod) throw new HttpError(404, 'pod_not_found');
    const canSeeTasks = req.user.role !== 'student' || req.user.team_id === id || pod.leadUserId === req.user.id;
    const tasks = canSeeTasks
      ? db.prepare('SELECT status, COUNT(*) AS count FROM tasks WHERE pod_id = ? GROUP BY status').all(id)
      : null;
    return { pod, tasks };
  });

  app.post('/api/seat', { preHandler: requireUser }, async (req) => {
    const input = parse(seatSchema, req.body);
    const settings = getSettings(db);
    if (!settings.seatChangeEnabled) throw new HttpError(403, 'seat_change_disabled');
    if (input.carry && !settings.chairCarryEnabled) throw new HttpError(403, 'chair_carry_disabled');
    if (seatLimiter.count(req.user.id) >= 4) throw new HttpError(429, 'slow_down');

    const move = input.carry ? carry(db, req.user.id, input.podId, input.slot) : sit(db, req.user.id, input.podId, input.slot);
    presence.set(req.user.id, { position: null, spot: null });
    seatLimiter.hit(req.user.id);
    hub.broadcast({ type: 'seat.moved', userId: req.user.id, ...move });
    audit(db, { actorId: req.user.id, action: move.carried ? 'seat.carry' : 'seat.move', details: move, ip: req.ip });
    return move;
  });

  // ---------- admin: pods & chairs ----------
  const admin = { preHandler: requireRole('admin') };
  const changed = () => hub.broadcast({ type: 'classroom.changed' });

  app.get('/api/admin/pods', admin, async () => ({ pods: listPods(db), chairs: listChairs(db) }));

  app.patch('/api/admin/pods/:id', admin, async (req) => {
    const { id } = parse(idParam, req.params);
    const patch = parse(podPatchSchema, req.body);
    const pod = getPod(db, id);
    if (!pod) throw new HttpError(404, 'pod_not_found');
    if (patch.unitId && !db.prepare('SELECT 1 FROM org_units WHERE id = ?').get(patch.unitId)) throw new HttpError(404, 'unit_not_found');
    if (patch.leadUserId && !getUserById(db, patch.leadUserId)) throw new HttpError(404, 'user_not_found');
    db.prepare('UPDATE pods SET name = ?, topic = ?, color = ?, unit_id = ?, lead_user_id = ? WHERE id = ?').run(
      patch.name ?? pod.name, patch.topic ?? pod.topic, (patch.color ?? pod.color).toLowerCase(),
      patch.unitId === undefined ? pod.unitId : patch.unitId,
      patch.leadUserId === undefined ? pod.leadUserId : patch.leadUserId, id);
    audit(db, { actorId: req.user.id, action: 'pod.update', target: String(id), details: patch, ip: req.ip });
    changed();
    return { pod: getPod(db, id) };
  });

  app.post('/api/admin/pods/:id/chairs', admin, async (req) => {
    const { id } = parse(idParam, req.params);
    const { slot } = parse(chairSchema, req.body);
    const chairId = addChair(db, id, slot);
    audit(db, { actorId: req.user.id, action: 'chair.add', target: String(chairId), details: { podId: id, slot }, ip: req.ip });
    changed();
    return { chairId };
  });

  app.delete('/api/admin/chairs/:id', admin, async (req) => {
    const { id } = parse(idParam, req.params);
    removeChair(db, id);
    audit(db, { actorId: req.user.id, action: 'chair.remove', target: String(id), ip: req.ip });
    changed();
    return { ok: true };
  });

  app.put('/api/admin/seats', admin, async (req) => {
    const { userId, podId, slot } = parse(adminSeatSchema, req.body);
    const user = getUserById(db, userId);
    if (!user) throw new HttpError(404, 'user_not_found');
    let move;
    if (podId === null) {
      move = { from: standUp(db, userId), to: null, carried: false };
    } else {
      if (!user.is_active) throw new HttpError(400, 'only_active_users_take_seats');
      if (slot === undefined) throw new HttpError(400, 'slot_required');
      move = sit(db, userId, podId, slot);
    }
    hub.broadcast({ type: 'seat.moved', userId, ...move });
    audit(db, { actorId: req.user.id, action: 'seat.assign', target: String(userId), details: move, ip: req.ip });
    return move;
  });
}
