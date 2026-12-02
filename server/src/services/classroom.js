import { HttpError } from '../lib/http.js';

export function toPod(row) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    topic: row.topic,
    color: row.color,
    x: row.pos_x,
    z: row.pos_z,
    capacity: row.capacity,
  };
}

export function listPods(db) {
  return db.prepare('SELECT * FROM pods ORDER BY sort_order, id').all().map(toPod);
}

export function getPod(db, id) {
  const row = db.prepare('SELECT * FROM pods WHERE id = ?').get(id);
  return row ? toPod(row) : null;
}

export function listSeats(db) {
  return db.prepare(`SELECT s.user_id AS userId, s.pod_id AS podId, s.seat_index AS seatIndex
                     FROM seats s JOIN users u ON u.id = s.user_id WHERE u.is_active = 1`).all();
}

export function getSeat(db, userId) {
  return db.prepare('SELECT pod_id AS podId, seat_index AS seatIndex FROM seats WHERE user_id = ?').get(userId) || null;
}

export function podMemberIds(db, podId) {
  return db.prepare('SELECT user_id FROM seats WHERE pod_id = ?').pluck().all(podId);
}

/** Atomically move (or unassign when podId is null) a user's seat. Returns { from, to }. */
export function moveSeat(db, userId, podId, seatIndex) {
  return db.transaction(() => {
    const from = getSeat(db, userId);
    if (podId === null) {
      db.prepare('DELETE FROM seats WHERE user_id = ?').run(userId);
      return { from, to: null };
    }
    const pod = getPod(db, podId);
    if (!pod) throw new HttpError(404, 'pod_not_found');
    if (seatIndex >= pod.capacity) throw new HttpError(400, 'invalid_seat');
    if (from && from.podId === podId && from.seatIndex === seatIndex) return { from, to: from };
    const occupant = db.prepare('SELECT user_id FROM seats WHERE pod_id = ? AND seat_index = ?').get(podId, seatIndex);
    if (occupant) throw new HttpError(409, 'seat_taken');
    db.prepare(`INSERT INTO seats (user_id, pod_id, seat_index, updated_at) VALUES (?, ?, ?, ?)
                ON CONFLICT(user_id) DO UPDATE SET pod_id = excluded.pod_id, seat_index = excluded.seat_index, updated_at = excluded.updated_at`)
      .run(userId, podId, seatIndex, Date.now());
    return { from, to: { podId, seatIndex } };
  })();
}
