export function audit(db, { actorId = null, action, target = null, details = null, ip = null }) {
  db.prepare('INSERT INTO audit_log (actor_id, action, target, details, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(actorId, action, target, details ? JSON.stringify(details) : null, ip, Date.now());
}
