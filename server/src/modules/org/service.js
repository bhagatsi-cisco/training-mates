import { HttpError } from '../../core/http.js';

export const UNIT_KINDS = ['company', 'division', 'department', 'group'];

export const toUnit = (r) => ({
  id: r.id, name: r.name, kind: r.kind, parentId: r.parent_id, leadUserId: r.lead_user_id, color: r.color, sortOrder: r.sort_order,
});

export function listUnits(db) {
  return db.prepare('SELECT * FROM org_units ORDER BY sort_order, id').all().map(toUnit);
}

/** Rejects re-parenting that would create a cycle (unit under its own descendant). */
export function assertNoCycle(db, unitId, parentId) {
  let cur = parentId;
  for (let depth = 0; cur && depth < 64; depth++) {
    if (cur === unitId) throw new HttpError(400, 'org_cycle');
    cur = db.prepare('SELECT parent_id FROM org_units WHERE id = ?').pluck().get(cur);
  }
}

/** Task counters per assignee and per pod for dashboards. */
export function taskStats(db, user) {
  const byUser = {};
  const byPod = {};
  const bump = (map, key, status, n) => {
    if (key == null) return;
    map[key] ??= { todo: 0, in_progress: 0, blocked: 0, done: 0 };
    map[key][status] += n;
  };
  const rows = db.prepare(`SELECT assignee_id, pod_id, status, COUNT(*) AS n FROM tasks
    WHERE (? = 1 OR assignee_id = ? OR pod_id = ? OR assignee_id IN (SELECT id FROM users WHERE team_id = ?)
      OR pod_id IN (SELECT id FROM pods WHERE lead_user_id = ?)
      OR assignee_id IN (SELECT u.id FROM users u JOIN pods p ON p.id = u.team_id WHERE p.lead_user_id = ?))
    GROUP BY assignee_id, pod_id, status`).all(user.role === 'admin' || user.role === 'instructor' ? 1 : 0, user.id, user.team_id, user.team_id, user.id, user.id);
  for (const r of rows) {
    bump(byUser, r.assignee_id, r.status, r.n);
    bump(byPod, r.pod_id, r.status, r.n);
  }
  return { byUser, byPod };
}
