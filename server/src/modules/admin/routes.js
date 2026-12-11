import { z } from 'zod';
import { parse } from '../../core/http.js';
import { requireRole } from '../../core/guards.js';
import { messagesToday } from '../chat/service.js';

const listQuery = z.strictObject({
  before: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export default async function adminRoutes(app) {
  const { db, hub } = app;
  const admin = { preHandler: requireRole('admin') };

  app.get('/api/admin/overview', admin, async () => {
    const count = (sql) => db.prepare(sql).pluck().get();
    const statuses = Object.fromEntries(db.prepare("SELECT status, COUNT(*) AS n FROM users WHERE is_active = 1 AND role != 'admin' GROUP BY status").all().map((r) => [r.status, r.n]));
    const tasks = Object.fromEntries(db.prepare('SELECT status, COUNT(*) AS n FROM tasks GROUP BY status').all().map((r) => [r.status, r.n]));
    return {
      users: count('SELECT COUNT(*) FROM users'),
      activeUsers: count('SELECT COUNT(*) FROM users WHERE is_active = 1'),
      pendingPasswordChange: count('SELECT COUNT(*) FROM users WHERE is_active = 1 AND must_change_password = 1'),
      seated: count('SELECT COUNT(*) FROM chairs WHERE occupant_id IS NOT NULL'),
      chairs: count('SELECT COUNT(*) FROM chairs'),
      online: hub.onlineIds().length,
      messagesToday: messagesToday(db),
      statuses,
      tasks,
    };
  });

  app.get('/api/admin/audit', admin, async (req) => {
    const q = parse(listQuery, req.query);
    const rows = db.prepare(`SELECT a.*, u.display_name AS actor_name FROM audit_log a
                             LEFT JOIN users u ON u.id = a.actor_id
                             WHERE a.id < ? ORDER BY a.id DESC LIMIT ?`)
      .all(q.before ?? Number.MAX_SAFE_INTEGER, q.limit);
    return {
      entries: rows.map((r) => ({
        id: r.id, actorId: r.actor_id, actorName: r.actor_name, action: r.action,
        target: r.target, details: r.details, ip: r.ip, createdAt: r.created_at,
      })),
    };
  });
}
