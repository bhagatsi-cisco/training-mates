import { HttpError } from '../../core/http.js';
import { getChairOf } from '../classroom/service.js';
import { isStaff } from '../users/service.js';

export const CHANNELS = ['global', 'pod', 'dm', 'announcements'];

export function toMessage(row) {
  return {
    id: row.id,
    channel: row.channel,
    podId: row.pod_id,
    senderId: row.sender_id,
    recipientId: row.recipient_id,
    body: row.deleted_at ? '' : row.body,
    deleted: Boolean(row.deleted_at),
    createdAt: row.created_at,
  };
}

/**
 * Central authorization for chat channels. Returns the resolved target
 * ({ channel, podId, peerId }) or throws. `write` applies posting rules.
 */
export function authorizeChannel(db, user, settings, { channel, podId, peerId }, { write = false } = {}) {
  const staff = isStaff(user);
  if (!settings.chatEnabled && !staff) throw new HttpError(403, 'chat_disabled');

  if (channel === 'global') return { channel, podId: null, peerId: null };

  if (channel === 'announcements') {
    if (write && !staff && !settings.announcementsOpenToAll) throw new HttpError(403, 'announcements_staff_only');
    return { channel, podId: null, peerId: null };
  }

  if (channel === 'pod') {
    if (!staff) {
      const seat = getChairOf(db, user.id);
      if (!seat) throw new HttpError(403, 'not_seated');
      if (podId !== undefined && podId !== seat.podId) throw new HttpError(403, 'forbidden');
      return { channel, podId: seat.podId, peerId: null };
    }
    if (!podId || !db.prepare('SELECT 1 FROM pods WHERE id = ?').get(podId)) throw new HttpError(404, 'pod_not_found');
    return { channel, podId, peerId: null };
  }

  if (channel === 'dm') {
    if (!settings.dmEnabled && !staff) throw new HttpError(403, 'dm_disabled');
    if (!peerId || peerId === user.id) throw new HttpError(400, 'invalid_peer');
    if (!db.prepare('SELECT 1 FROM users WHERE id = ? AND is_active = 1').get(peerId)) throw new HttpError(404, 'peer_not_found');
    return { channel, podId: null, peerId };
  }

  throw new HttpError(400, 'invalid_channel');
}

export function history(db, user, target, { before, limit }) {
  const cursor = before ?? Number.MAX_SAFE_INTEGER;
  let rows;
  if (target.channel === 'global' || target.channel === 'announcements') {
    rows = db.prepare('SELECT * FROM messages WHERE channel = ? AND id < ? ORDER BY id DESC LIMIT ?').all(target.channel, cursor, limit);
  } else if (target.channel === 'pod') {
    rows = db.prepare(`SELECT * FROM messages WHERE channel = 'pod' AND pod_id = ? AND id < ? ORDER BY id DESC LIMIT ?`)
      .all(target.podId, cursor, limit);
  } else {
    rows = db.prepare(`SELECT * FROM messages WHERE channel = 'dm' AND id < ?
                         AND ((sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?))
                       ORDER BY id DESC LIMIT ?`)
      .all(cursor, user.id, target.peerId, target.peerId, user.id, limit);
  }
  return rows.reverse().map(toMessage);
}

export function insertMessage(db, senderId, target, body) {
  const info = db.prepare(`INSERT INTO messages (sender_id, channel, pod_id, recipient_id, body, created_at)
                           VALUES (?, ?, ?, ?, ?, ?)`)
    .run(senderId, target.channel, target.podId, target.peerId, body, Date.now());
  return toMessage(db.prepare('SELECT * FROM messages WHERE id = ?').get(info.lastInsertRowid));
}

export function messagesToday(db) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  return db.prepare('SELECT COUNT(*) FROM messages WHERE created_at >= ? AND deleted_at IS NULL').pluck().get(start.getTime());
}
