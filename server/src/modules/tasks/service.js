import { HttpError } from '../../core/http.js';
import { isStaff } from '../users/service.js';

export const TASK_STATUSES = ['todo', 'in_progress', 'blocked', 'done'];
export const PRIORITIES = ['low', 'medium', 'high'];

export function toTask(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    assigneeId: row.assignee_id,
    podId: row.pod_id,
    createdBy: row.created_by,
    dueAt: row.due_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listTasks(db, { assigneeId, podId, status, limit = 200 }, user) {
  return db.prepare(`SELECT * FROM tasks
                     WHERE (? IS NULL OR assignee_id = ?) AND (? IS NULL OR pod_id = ?) AND (? IS NULL OR status = ?)
                       AND (? = 1 OR assignee_id = ? OR pod_id = ? OR assignee_id IN (SELECT id FROM users WHERE team_id = ?)
                         OR pod_id IN (SELECT id FROM pods WHERE lead_user_id = ?)
                         OR assignee_id IN (SELECT u.id FROM users u JOIN pods p ON p.id = u.team_id WHERE p.lead_user_id = ?))
                     ORDER BY CASE status WHEN 'blocked' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'todo' THEN 2 ELSE 3 END,
                              CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, updated_at DESC
                     LIMIT ?`)
    .all(assigneeId ?? null, assigneeId ?? null, podId ?? null, podId ?? null, status ?? null, status ?? null,
      isStaff(user) ? 1 : 0, user.id, user.team_id, user.team_id, user.id, user.id, limit)
    .map(toTask);
}

export function getTask(db, id) {
  const row = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!row) throw new HttpError(404, 'task_not_found');
  return row;
}

export function ledPodIds(db, userId) {
  return new Set(db.prepare('SELECT id FROM pods WHERE lead_user_id = ?').pluck().all(userId));
}

/** Staff manage everything; a team lead manages tasks of their own team. */
export function canManage(db, user, { podId, assigneeId }) {
  if (isStaff(user)) return true;
  const led = ledPodIds(db, user.id);
  if (!led.size) return false;
  if (podId && led.has(podId)) return true;
  if (assigneeId) {
    const team = db.prepare('SELECT team_id FROM users WHERE id = ?').pluck().get(assigneeId);
    return led.has(team);
  }
  return false;
}

export function createTask(db, userId, t) {
  const now = Date.now();
  const info = db.prepare(`INSERT INTO tasks (title, description, status, priority, assignee_id, pod_id, created_by, due_at, created_at, updated_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(t.title, t.description, t.status, t.priority, t.assigneeId, t.podId, userId, t.dueAt, now, now);
  return toTask(db.prepare('SELECT * FROM tasks WHERE id = ?').get(info.lastInsertRowid));
}
