import { hashToken, newToken } from '../../core/crypto.js';

export function createSession(db, config, userId, { ip, userAgent }) {
  const token = newToken();
  const csrfToken = newToken();
  const now = Date.now();
  db.prepare(`INSERT INTO sessions (token_hash, user_id, csrf_token, created_at, last_seen_at, expires_at, ip, user_agent)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(hashToken(token), userId, csrfToken, now, now, now + config.sessionIdleMs, ip, (userAgent || '').slice(0, 256));
  return { token, csrfToken };
}

/** Returns { session, user } for a valid token, sliding the idle expiry. */
export function getSession(db, config, token) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 128) return null;
  const tokenHash = hashToken(token);
  const row = db.prepare(`SELECT s.id AS sid, s.token_hash, s.csrf_token, s.created_at AS s_created, s.last_seen_at, s.expires_at,
                                 u.*
                          FROM sessions s JOIN users u ON u.id = s.user_id
                          WHERE s.token_hash = ?`).get(tokenHash);
  if (!row) return null;
  const now = Date.now();
  if (row.expires_at <= now || !row.is_active) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(row.sid);
    return null;
  }
  if (now - row.last_seen_at > 5 * 60 * 1000) {
    const expires = Math.min(row.s_created + config.sessionAbsoluteMs, now + config.sessionIdleMs);
    db.prepare('UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE id = ?').run(now, expires, row.sid);
  }
  const { sid, token_hash, csrf_token, s_created, last_seen_at, expires_at, ...user } = row;
  return { session: { id: sid, tokenHash: token_hash, csrfToken: csrf_token }, user };
}

export function isSessionValid(db, tokenHash) {
  const row = db.prepare(`SELECT s.expires_at, u.is_active FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`).get(tokenHash);
  return Boolean(row && row.is_active && row.expires_at > Date.now());
}

export function deleteSession(db, sessionId) {
  db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
}

export function revokeUserSessions(db, userId, exceptSessionId = null) {
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND id IS NOT ?').run(userId, exceptSessionId);
}

export function purgeExpiredSessions(db) {
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
}

export function listUserSessions(db, userId) {
  return db.prepare(`SELECT id, created_at, last_seen_at, ip, user_agent FROM sessions
                     WHERE user_id = ? AND expires_at > ? ORDER BY last_seen_at DESC`).all(userId, Date.now());
}
