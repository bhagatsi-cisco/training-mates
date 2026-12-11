import { z } from 'zod';
import { parse, HttpError, SlidingLimiter, cleanText } from '../../core/http.js';
import { requireUser } from '../../core/guards.js';
import { getSettings } from '../settings/service.js';

const createSchema = z.strictObject({
  toId: z.number().int().positive(),
  message: z.string().max(560).transform((s) => cleanText(s).trim()).pipe(z.string().min(1).max(140)),
});
const listSchema = z.strictObject({
  toId: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

const kudosLimiter = new SlidingLimiter({ max: 10, windowMs: 60 * 60 * 1000 });

const toKudos = (r) => ({ id: r.id, fromId: r.from_id, toId: r.to_id, message: r.message, createdAt: r.created_at });

export default async function kudosRoutes(app) {
  const { db, hub } = app;

  app.get('/api/kudos', { preHandler: requireUser }, async (req) => {
    const q = parse(listSchema, req.query);
    const rows = db.prepare('SELECT * FROM kudos WHERE (? IS NULL OR to_id = ?) ORDER BY id DESC LIMIT ?')
      .all(q.toId ?? null, q.toId ?? null, q.limit);
    return { kudos: rows.map(toKudos) };
  });

  app.post('/api/kudos', { preHandler: requireUser }, async (req) => {
    const { toId, message } = parse(createSchema, req.body);
    if (!getSettings(db).kudosEnabled) throw new HttpError(403, 'kudos_disabled');
    if (toId === req.user.id) throw new HttpError(400, 'no_self_kudos');
    if (!db.prepare('SELECT 1 FROM users WHERE id = ? AND is_active = 1').get(toId)) throw new HttpError(404, 'user_not_found');
    if (!kudosLimiter.hit(req.user.id)) throw new HttpError(429, 'slow_down');
    const info = db.prepare('INSERT INTO kudos (from_id, to_id, message, created_at) VALUES (?, ?, ?, ?)').run(req.user.id, toId, message, Date.now());
    const kudos = toKudos(db.prepare('SELECT * FROM kudos WHERE id = ?').get(info.lastInsertRowid));
    hub.broadcast({ type: 'kudos.created', kudos });
    return { kudos };
  });
}
