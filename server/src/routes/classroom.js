import { z } from 'zod';
import { parse, HttpError, SlidingLimiter, cleanText } from '../lib/http.js';
import { requireUser } from '../plugins/guards.js';
import { listPods, listSeats, moveSeat, podMemberIds } from '../services/classroom.js';
import { listActiveUsers, toPublicUser, toMe, avatarSchema, getUserById } from '../services/users.js';
import { getSettings } from '../services/settings.js';
import { authorizeChannel, history, insertMessage, messagesToday } from '../services/chat.js';
import { audit } from '../services/audit.js';

const id = z.number().int().positive();

const seatSchema = z.strictObject({ podId: id, seatIndex: z.number().int().min(0).max(11) });

const sendSchema = z.strictObject({
  channel: z.enum(['global', 'pod', 'dm']),
  podId: id.optional(),
  peerId: id.optional(),
  body: z.string().max(4000).transform((s) => cleanText(s).trim()).pipe(z.string().min(1).max(1000)),
});

const historySchema = z.strictObject({
  channel: z.enum(['global', 'pod', 'dm']),
  podId: z.coerce.number().int().positive().optional(),
  peerId: z.coerce.number().int().positive().optional(),
  before: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

const chatLimiter = new SlidingLimiter({ max: 10, windowMs: 15_000 });
const seatLimiter = new SlidingLimiter({ max: 1, windowMs: 4_000 });

export default async function classroomRoutes(app) {
  const { db, hub } = app;

  app.get('/api/classroom', { preHandler: requireUser }, async (req) => ({
    me: toMe(req.user),
    settings: getSettings(db),
    pods: listPods(db),
    seats: listSeats(db),
    users: listActiveUsers(db).map(toPublicUser),
    online: hub.onlineIds(),
    stats: { messagesToday: messagesToday(db) },
  }));

  app.put('/api/me/avatar', { preHandler: requireUser }, async (req) => {
    const avatar = parse(avatarSchema, req.body);
    db.prepare('UPDATE users SET avatar = ? WHERE id = ?').run(JSON.stringify(avatar), req.user.id);
    const user = toPublicUser(getUserById(db, req.user.id));
    hub.broadcast({ type: 'user.updated', user });
    return { user };
  });

  app.post('/api/seat', { preHandler: requireUser }, async (req) => {
    const { podId, seatIndex } = parse(seatSchema, req.body);
    if (req.user.role !== 'student') throw new HttpError(403, 'only_students_take_seats');
    if (!getSettings(db).seatChangeEnabled) throw new HttpError(403, 'seat_change_disabled');
    if (seatLimiter.count(req.user.id) >= 1) throw new HttpError(429, 'slow_down');

    const { from, to } = moveSeat(db, req.user.id, podId, seatIndex);
    seatLimiter.hit(req.user.id);
    hub.broadcast({ type: 'seat.moved', userId: req.user.id, from, to });
    audit(db, { actorId: req.user.id, action: 'seat.move', details: { from, to }, ip: req.ip });
    return { from, to };
  });

  app.get('/api/chat/history', { preHandler: requireUser }, async (req) => {
    const q = parse(historySchema, req.query);
    const target = authorizeChannel(db, req.user, getSettings(db), q);
    return { target, messages: history(db, req.user, target, q) };
  });

  app.post('/api/chat/messages', { preHandler: requireUser }, async (req) => {
    const input = parse(sendSchema, req.body);
    const target = authorizeChannel(db, req.user, getSettings(db), input);
    if (!chatLimiter.hit(req.user.id)) throw new HttpError(429, 'slow_down');

    const message = insertMessage(db, req.user.id, target, input.body);
    const event = { type: 'chat.message', message };
    if (target.channel === 'global') hub.broadcast(event);
    else if (target.channel === 'pod') {
      hub.sendToUsers(podMemberIds(db, target.podId), event);
      hub.sendToRoles(['admin', 'instructor'], event);
    } else hub.sendToUsers([req.user.id, target.peerId], event);
    return { message };
  });
}
