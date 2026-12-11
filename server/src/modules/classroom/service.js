import { HttpError } from '../../core/http.js';

export const MAX_POD_SLOTS = 32;

export function toPod(row) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    topic: row.topic,
    color: row.color,
    x: row.pos_x,
    z: row.pos_z,
    capacity: row.chair_slots,
    maxSlots: MAX_POD_SLOTS,
    unitId: row.unit_id,
    leadUserId: row.lead_user_id,
  };
}

export function listPods(db) {
  return db.prepare('SELECT * FROM pods ORDER BY sort_order, id').all().map(toPod);
}

export function getPod(db, id) {
  const row = db.prepare('SELECT * FROM pods WHERE id = ?').get(id);
  return row ? toPod(row) : null;
}

const CHAIR_COLS = `c.id, c.pod_id AS podId, c.slot,
  CASE WHEN u.is_active = 1 THEN c.occupant_id END AS occupantId`;

export function listChairs(db) {
  return db.prepare(`SELECT ${CHAIR_COLS} FROM chairs c LEFT JOIN users u ON u.id = c.occupant_id ORDER BY c.pod_id, c.slot`).all();
}

export function getChairOf(db, userId) {
  return db.prepare('SELECT id AS chairId, pod_id AS podId, slot FROM chairs WHERE occupant_id = ?').get(userId) || null;
}

/** People currently sitting at a pod (used for table-chat delivery). */
export function podMemberIds(db, podId) {
  return db.prepare('SELECT occupant_id FROM chairs WHERE pod_id = ? AND occupant_id IS NOT NULL').pluck().all(podId);
}

function chairAt(db, podId, slot) {
  return db.prepare('SELECT * FROM chairs WHERE pod_id = ? AND slot = ?').get(podId, slot);
}

function requirePodSlot(db, podId, slot) {
  const pod = getPod(db, podId);
  if (!pod) throw new HttpError(404, 'pod_not_found');
  if (slot >= pod.capacity) throw new HttpError(400, 'invalid_slot');
  return pod;
}

/** Sit on an existing empty chair. */
export function sit(db, userId, podId, slot) {
  return db.transaction(() => {
    requirePodSlot(db, podId, slot);
    const from = getChairOf(db, userId);
    const chair = chairAt(db, podId, slot);
    if (!chair) throw new HttpError(404, 'no_chair_here');
    if (chair.occupant_id === userId) return { from, to: from, carried: false };
    if (chair.occupant_id) throw new HttpError(409, 'seat_taken');
    const now = Date.now();
    db.prepare('UPDATE chairs SET occupant_id = NULL, updated_at = ? WHERE occupant_id = ?').run(now, userId);
    db.prepare('UPDATE chairs SET occupant_id = ?, updated_at = ? WHERE id = ?').run(userId, now, chair.id);
    return { from, to: { chairId: chair.id, podId, slot }, carried: false };
  })();
}

/** Carry the chair you're sitting on to a free slot (no chair there yet). */
export function carry(db, userId, podId, slot) {
  return db.transaction(() => {
    requirePodSlot(db, podId, slot);
    const from = getChairOf(db, userId);
    if (!from) throw new HttpError(400, 'no_chair_to_carry');
    if (chairAt(db, podId, slot)) throw new HttpError(409, 'slot_taken');
    db.prepare('UPDATE chairs SET pod_id = ?, slot = ?, updated_at = ? WHERE id = ?').run(podId, slot, Date.now(), from.chairId);
    return { from, to: { chairId: from.chairId, podId, slot }, carried: true };
  })();
}

export function standUp(db, userId) {
  const from = getChairOf(db, userId);
  if (from) db.prepare('UPDATE chairs SET occupant_id = NULL, updated_at = ? WHERE id = ?').run(Date.now(), from.chairId);
  return from;
}

export function addChair(db, podId, slot) {
  return db.transaction(() => {
    const pod = getPod(db, podId);
    if (!pod) throw new HttpError(404, 'pod_not_found');
    if (slot > pod.capacity || slot >= MAX_POD_SLOTS) throw new HttpError(400, 'invalid_slot');
    if (chairAt(db, podId, slot)) throw new HttpError(409, 'slot_taken');
    if (slot === pod.capacity) db.prepare('UPDATE pods SET chair_slots = ? WHERE id = ?').run(slot + 1, podId);
    const info = db.prepare('INSERT INTO chairs (pod_id, slot, updated_at) VALUES (?, ?, ?)').run(podId, slot, Date.now());
    return info.lastInsertRowid;
  })();
}

export function removeChair(db, chairId) {
  const chair = db.prepare('SELECT * FROM chairs WHERE id = ?').get(chairId);
  if (!chair) throw new HttpError(404, 'chair_not_found');
  if (chair.occupant_id) throw new HttpError(409, 'chair_occupied');
  db.prepare('DELETE FROM chairs WHERE id = ?').run(chairId);
}

export function restoreHomeSeat(db, user) {
  if (user.role !== 'student' || !user.home_pod_id || user.home_slot == null) return null;
  return db.transaction(() => {
    const pod = getPod(db, user.home_pod_id);
    if (!pod || user.home_slot >= pod.capacity) return null;
    const current = getChairOf(db, user.id);
    const preferred = chairAt(db, pod.id, user.home_slot);
    if (preferred?.occupant_id === user.id) return null;
    if (preferred && !preferred.occupant_id) return sit(db, user.id, pod.id, user.home_slot);
    if (!preferred && current) return carry(db, user.id, pod.id, user.home_slot);
    if (!preferred) {
      addChair(db, pod.id, user.home_slot);
      return sit(db, user.id, pod.id, user.home_slot);
    }
    const free = db.prepare('SELECT slot FROM chairs WHERE pod_id = ? AND occupant_id IS NULL ORDER BY slot LIMIT 1').get(pod.id);
    if (free) return sit(db, user.id, pod.id, free.slot);
    for (let slot = 0; slot < pod.capacity; slot++) {
      if (chairAt(db, pod.id, slot)) continue;
      if (current) return carry(db, user.id, pod.id, slot);
      addChair(db, pod.id, slot);
      return sit(db, user.id, pod.id, slot);
    }
    if (pod.capacity < MAX_POD_SLOTS) {
      addChair(db, pod.id, pod.capacity);
      return sit(db, user.id, pod.id, pod.capacity);
    }
    return null;
  })();
}
