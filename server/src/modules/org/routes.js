import { z } from 'zod';
import { parse, HttpError, cleanText } from '../../core/http.js';
import { requireUser, requireRole } from '../../core/guards.js';
import { audit } from '../../core/audit.js';
import { UNIT_KINDS, listUnits, assertNoCycle, taskStats } from './service.js';

const idParam = z.strictObject({ id: z.coerce.number().int().positive() });
const unitSchema = z.strictObject({
  name: z.string().max(240).transform((s) => cleanText(s).trim()).pipe(z.string().min(1).max(60)),
  kind: z.enum(UNIT_KINDS),
  parentId: z.number().int().positive().nullable(),
  leadUserId: z.number().int().positive().nullable(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  sortOrder: z.number().int().min(0).max(999),
});

export default async function orgRoutes(app) {
  const { db, hub } = app;
  const admin = { preHandler: requireRole('admin') };
  const changed = () => hub.broadcast({ type: 'classroom.changed' });

  const assertRefs = ({ parentId, leadUserId }) => {
    if (parentId && !db.prepare('SELECT 1 FROM org_units WHERE id = ?').get(parentId)) throw new HttpError(404, 'parent_not_found');
    if (leadUserId && !db.prepare('SELECT 1 FROM users WHERE id = ?').get(leadUserId)) throw new HttpError(404, 'user_not_found');
  };

  app.get('/api/org', { preHandler: requireUser }, async (req) => ({ units: listUnits(db), taskStats: taskStats(db, req.user) }));

  app.post('/api/admin/units', admin, async (req) => {
    const u = parse(unitSchema.partial({ parentId: true, leadUserId: true, color: true, sortOrder: true }), req.body);
    assertRefs(u);
    const info = db.prepare('INSERT INTO org_units (name, kind, parent_id, lead_user_id, color, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(u.name, u.kind, u.parentId ?? null, u.leadUserId ?? null, u.color ?? '#818cf8', u.sortOrder ?? 0, Date.now());
    audit(db, { actorId: req.user.id, action: 'unit.create', target: String(info.lastInsertRowid), ip: req.ip });
    changed();
    return { id: info.lastInsertRowid };
  });

  app.patch('/api/admin/units/:id', admin, async (req) => {
    const { id } = parse(idParam, req.params);
    const patch = parse(unitSchema.partial(), req.body);
    const cur = db.prepare('SELECT * FROM org_units WHERE id = ?').get(id);
    if (!cur) throw new HttpError(404, 'unit_not_found');
    assertRefs(patch);
    if (patch.parentId !== undefined) assertNoCycle(db, id, patch.parentId);
    db.prepare('UPDATE org_units SET name = ?, kind = ?, parent_id = ?, lead_user_id = ?, color = ?, sort_order = ? WHERE id = ?').run(
      patch.name ?? cur.name, patch.kind ?? cur.kind,
      patch.parentId === undefined ? cur.parent_id : patch.parentId,
      patch.leadUserId === undefined ? cur.lead_user_id : patch.leadUserId,
      patch.color ?? cur.color, patch.sortOrder ?? cur.sort_order, id);
    audit(db, { actorId: req.user.id, action: 'unit.update', target: String(id), details: patch, ip: req.ip });
    changed();
    return { ok: true };
  });

  app.delete('/api/admin/units/:id', admin, async (req) => {
    const { id } = parse(idParam, req.params);
    if (db.prepare('SELECT 1 FROM org_units WHERE parent_id = ?').get(id)) throw new HttpError(409, 'unit_has_children');
    const info = db.prepare('DELETE FROM org_units WHERE id = ?').run(id);
    if (!info.changes) throw new HttpError(404, 'unit_not_found');
    audit(db, { actorId: req.user.id, action: 'unit.delete', target: String(id), ip: req.ip });
    changed();
    return { ok: true };
  });
}
