import { z } from 'zod';
import { parse, HttpError, cleanText } from '../../core/http.js';
import { requireUser, requireRole } from '../../core/guards.js';
import { audit } from '../../core/audit.js';
import { insertMessage } from '../chat/service.js';
import { listNotices, getNotice, createNotice } from './service.js';

const text = (min, max) => z.string().max(max * 4).transform((s) => cleanText(s).trim()).pipe(z.string().min(min).max(max));
const idParam = z.strictObject({ id: z.coerce.number().int().positive() });

const createSchema = z.strictObject({
  kind: z.enum(['announcement', 'event']).default('announcement'),
  title: text(1, 80),
  body: text(1, 1000),
  pinned: z.boolean().default(true),
  postToChat: z.boolean().default(true),
});

const patchSchema = z.strictObject({
  title: text(1, 80),
  body: text(1, 1000),
  pinned: z.boolean(),
}).partial();

const staff = { preHandler: requireRole('admin', 'instructor') };

export default async function noticesRoutes(app) {
  const { db, hub } = app;
  const changed = () => hub.broadcast({ type: 'notices.changed' });

  app.get('/api/notices', { preHandler: requireUser }, async () => ({ notices: listNotices(db) }));

  app.post('/api/notices', staff, async (req) => {
    const input = parse(createSchema, req.body);
    const id = createNotice(db, { ...input, authorId: req.user.id });
    if (input.postToChat) {
      const message = insertMessage(db, req.user.id, { channel: 'announcements', podId: null, peerId: null }, `${input.title}\n${input.body}`);
      hub.broadcast({ type: 'chat.message', message });
    }
    audit(db, { actorId: req.user.id, action: 'notice.create', target: String(id), ip: req.ip });
    changed();
    return { id };
  });

  app.post('/api/notices/from-message/:id', staff, async (req) => {
    const { id } = parse(idParam, req.params);
    const msg = db.prepare(`SELECT m.*, u.display_name AS sender FROM messages m JOIN users u ON u.id = m.sender_id
                            WHERE m.id = ? AND m.channel IN ('announcements', 'global') AND m.deleted_at IS NULL`).get(id);
    if (!msg) throw new HttpError(404, 'message_not_found');
    const noticeId = createNotice(db, { kind: 'announcement', title: `From ${msg.sender}`.slice(0, 80), body: msg.body, authorId: req.user.id, pinned: true });
    audit(db, { actorId: req.user.id, action: 'notice.pin_message', target: String(id), ip: req.ip });
    changed();
    return { id: noticeId };
  });

  app.patch('/api/notices/:id', staff, async (req) => {
    const { id } = parse(idParam, req.params);
    const patch = parse(patchSchema, req.body);
    const n = getNotice(db, id);
    if (!n) throw new HttpError(404, 'notice_not_found');
    if (n.kind === 'system' && req.user.role !== 'admin') throw new HttpError(403, 'forbidden');
    db.prepare('UPDATE notices SET title = ?, body = ?, pinned = ?, updated_at = ? WHERE id = ?')
      .run(patch.title ?? n.title, patch.body ?? n.body, patch.pinned === undefined ? n.pinned : Number(patch.pinned), Date.now(), id);
    audit(db, { actorId: req.user.id, action: 'notice.update', target: String(id), ip: req.ip });
    changed();
    return { ok: true };
  });

  app.delete('/api/notices/:id', staff, async (req) => {
    const { id } = parse(idParam, req.params);
    const n = getNotice(db, id);
    if (!n) throw new HttpError(404, 'notice_not_found');
    if (n.kind === 'system' && req.user.role !== 'admin') throw new HttpError(403, 'forbidden');
    db.prepare('DELETE FROM notices WHERE id = ?').run(id);
    audit(db, { actorId: req.user.id, action: 'notice.delete', target: String(id), ip: req.ip });
    changed();
    return { ok: true };
  });
}
