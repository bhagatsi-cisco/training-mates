import { z } from 'zod';
import { parse, HttpError, cleanText } from '../../core/http.js';
import { requireUser } from '../../core/guards.js';
import { audit } from '../../core/audit.js';
import { TASK_STATUSES, PRIORITIES, listTasks, getTask, canManage, createTask, toTask } from './service.js';

const text = (min, max) => z.string().max(max * 4).transform((s) => cleanText(s).trim()).pipe(z.string().min(min).max(max));
const idParam = z.strictObject({ id: z.coerce.number().int().positive() });
const optId = z.number().int().positive().nullable();

const createSchema = z.strictObject({
  title: text(1, 120),
  description: text(0, 2000).default(''),
  status: z.enum(TASK_STATUSES).default('todo'),
  priority: z.enum(PRIORITIES).default('medium'),
  assigneeId: optId.default(null),
  podId: optId.default(null),
  dueAt: z.number().int().positive().nullable().default(null),
});

const patchSchema = z.strictObject({
  title: text(1, 120),
  description: text(0, 2000),
  status: z.enum(TASK_STATUSES),
  priority: z.enum(PRIORITIES),
  assigneeId: optId,
  podId: optId,
  dueAt: z.number().int().positive().nullable(),
}).partial();

const listSchema = z.strictObject({
  assigneeId: z.coerce.number().int().positive().optional(),
  podId: z.coerce.number().int().positive().optional(),
  status: z.enum(TASK_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});

export default async function tasksRoutes(app) {
  const { db, hub } = app;
  const audience = (task) => {
    if (!task) return [];
    return db.prepare(`SELECT id FROM users WHERE is_active = 1 AND role = 'student'
      AND (id = ? OR team_id = ? OR team_id = (SELECT team_id FROM users WHERE id = ?)
        OR id IN (SELECT lead_user_id FROM pods WHERE id = ? OR id = (SELECT team_id FROM users WHERE id = ?)))`)
      .pluck().all(task.assigneeId, task.podId, task.assigneeId, task.podId, task.assigneeId);
  };
  const changed = (task, previous = null) => {
    const currentIds = new Set(audience(task));
    hub.sendToUsers(audience(previous).filter((id) => !currentIds.has(id)), { type: 'tasks.changed' });
    hub.sendToUsers([...currentIds], { type: 'tasks.changed', task });
    hub.sendToRoles(['admin', 'instructor'], { type: 'tasks.changed', task });
  };

  const assertRefs = ({ assigneeId, podId }) => {
    if (assigneeId && !db.prepare('SELECT 1 FROM users WHERE id = ? AND is_active = 1').get(assigneeId)) throw new HttpError(404, 'assignee_not_found');
    if (podId && !db.prepare('SELECT 1 FROM pods WHERE id = ?').get(podId)) throw new HttpError(404, 'pod_not_found');
  };

  app.get('/api/tasks', { preHandler: requireUser }, async (req) => ({ tasks: listTasks(db, parse(listSchema, req.query), req.user) }));

  app.post('/api/tasks', { preHandler: requireUser }, async (req) => {
    const input = parse(createSchema, req.body);
    assertRefs(input);
    if (!canManage(db, req.user, input)) throw new HttpError(403, 'forbidden');
    const task = createTask(db, req.user.id, input);
    audit(db, { actorId: req.user.id, action: 'task.create', target: String(task.id), ip: req.ip });
    changed(task);
    return { task };
  });

  app.patch('/api/tasks/:id', { preHandler: requireUser }, async (req) => {
    const { id } = parse(idParam, req.params);
    const patch = parse(patchSchema, req.body);
    const row = getTask(db, id);
    const current = toTask(row);
    const manager = canManage(db, req.user, current);
    const isAssignee = current.assigneeId === req.user.id;
    const onlyStatus = Object.keys(patch).every((k) => k === 'status');
    if (!manager && !(isAssignee && onlyStatus)) throw new HttpError(403, 'forbidden');
    const next = { ...current, ...patch };
    assertRefs(next);
    // A team lead must not move a task outside the team they lead.
    if (manager && !canManage(db, req.user, next)) throw new HttpError(403, 'forbidden');
    db.prepare(`UPDATE tasks SET title = ?, description = ?, status = ?, priority = ?, assignee_id = ?, pod_id = ?, due_at = ?, updated_at = ?
                WHERE id = ?`)
      .run(next.title, next.description, next.status, next.priority, next.assigneeId, next.podId, next.dueAt, Date.now(), id);
    const task = toTask(getTask(db, id));
    audit(db, { actorId: req.user.id, action: 'task.update', target: String(id), details: patch, ip: req.ip });
    changed(task, current);
    return { task };
  });

  app.delete('/api/tasks/:id', { preHandler: requireUser }, async (req) => {
    const { id } = parse(idParam, req.params);
    const task = toTask(getTask(db, id));
    if (!canManage(db, req.user, task)) throw new HttpError(403, 'forbidden');
    db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
    audit(db, { actorId: req.user.id, action: 'task.delete', target: String(id), ip: req.ip });
    changed(null, task);
    return { ok: true };
  });
}
