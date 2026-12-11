import { z } from 'zod';
import { parse, HttpError, SlidingLimiter, cleanText } from '../../core/http.js';
import { requireUser, requireRole } from '../../core/guards.js';
import { audit } from '../../core/audit.js';
import { getSettings } from '../settings/service.js';
import { podMemberIds } from '../classroom/service.js';
import { CHANNELS, authorizeChannel, history, insertMessage, toMessage } from './service.js';

const id = z.number().int().positive();

const sendSchema = z.strictObject({
  channel: z.enum(CHANNELS),
  podId: id.optional(),
  peerId: id.optional(),
  body: z.string().max(4000).transform((s) => cleanText(s).trim()).pipe(z.string().min(1).max(1000)),
});

const historySchema = z.strictObject({
  channel: z.enum(CHANNELS),
  podId: z.coerce.number().int().positive().optional(),
  peerId: z.coerce.number().int().positive().optional(),
  before: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

const modQuery = z.strictObject({
  channel: z.enum(['global', 'pod', 'announcements']).optional(),
  before: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

const chatLimiter = new SlidingLimiter({ max: 10, windowMs: 15_000 });

export default async function chatRoutes(app) {
  const { db, hub } = app;

  app.get('/api/chat/history', { preHandler: requireUser }, async (req) => {
    const q = parse(historySchema, req.query);
    const target = authorizeChannel(db, req.user, getSettings(db), q);
    return { target, messages: history(db, req.user, target, q) };
  });

  app.post('/api/chat/messages', { preHandler: requireUser }, async (req) => {
    const input = parse(sendSchema, req.body);
    const target = authorizeChannel(db, req.user, getSettings(db), input, { write: true });
    if (!chatLimiter.hit(req.user.id)) throw new HttpError(429, 'slow_down');

    const message = insertMessage(db, req.user.id, target, input.body);
    const event = { type: 'chat.message', message };
    if (target.channel === 'pod') {
      hub.sendToUsers(podMemberIds(db, target.podId), event);
      hub.sendToRoles(['admin', 'instructor'], event);
    } else if (target.channel === 'dm') {
      hub.sendToUsers([req.user.id, target.peerId], event);
    } else {
      hub.broadcast(event);
    }
    return { message };
  });

  // ---------- moderation (direct messages are private and never listed) ----------
  app.get('/api/admin/messages', { preHandler: requireRole('admin') }, async (req) => {
    const q = parse(modQuery, req.query);
    const rows = db.prepare(`SELECT m.*, s.display_name AS sender_name, p.name AS pod_name
                             FROM messages m
                             JOIN users s ON s.id = m.sender_id
                             LEFT JOIN pods p ON p.id = m.pod_id
                             WHERE m.channel != 'dm' AND (? IS NULL OR m.channel = ?) AND m.id < ?
                             ORDER BY m.id DESC LIMIT ?`)
      .all(q.channel ?? null, q.channel ?? null, q.before ?? Number.MAX_SAFE_INTEGER, q.limit);
    return {
      messages: rows.map((r) => ({ ...toMessage(r), body: r.body, senderName: r.sender_name, podName: r.pod_name })),
    };
  });

  // Staff (instructor/admin) can moderate public, table and announcement channels.
  app.delete('/api/chat/messages/:id', { preHandler: requireRole('admin', 'instructor') }, async (req) => {
    const { id: msgId } = parse(z.strictObject({ id: z.coerce.number().int().positive() }), req.params);
    const info = db.prepare("UPDATE messages SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL AND channel != 'dm'").run(Date.now(), msgId);
    if (!info.changes) throw new HttpError(404, 'message_not_found');
    audit(db, { actorId: req.user.id, action: 'message.delete', target: String(msgId), ip: req.ip });
    hub.broadcast({ type: 'chat.deleted', id: msgId });
    return { ok: true };
  });
}
