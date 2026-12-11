import { HttpError } from '../../core/http.js';
import { hashToken } from '../../core/crypto.js';
import { getSettings, settingsForUser } from '../settings/service.js';
import { getUserById, parsePreferences, toMe } from '../users/service.js';
import { getChairOf } from '../classroom/service.js';
import { SPOTS, ACTIVITIES } from './state.js';
import { startingPosition, walkStep } from './movement.js';

const BOUNDS = { x: 25, yMin: -1, yMax: 15, z: 40 };
const WINDOW_MS = 2_000;
const SOFT_LIMIT = 20;
const HARD_LIMIT = 100;
const AMENITIES = {
  coffee: { x: -13, z: 30, stand: { x: -13, z: 28.35 } },
  water: { x: -8, z: 30, stand: { x: -8, z: 28.35 } },
  snack: { x: -3, z: 30, stand: { x: -3, z: 28.35 } },
  massageLeft: { x: 7, z: 30, stand: { x: 7, z: 28.2 }, lockMs: 12000 },
  massageRight: { x: 13, z: 30, stand: { x: 13, z: 28.2 }, lockMs: 12000 },
  sofaLeft: { x: 16.9, z: 25, stand: { x: 16.9, z: 23.5 }, lockMs: 14000 },
  sofaRight: { x: 19.1, z: 25, stand: { x: 19.1, z: 23.5 }, lockMs: 14000 },
};

const finite = (n) => typeof n === 'number' && Number.isFinite(n);
const round = (n) => Math.round(n * 100) / 100;

/** Per-socket flood control: drop above SOFT_LIMIT, disconnect above HARD_LIMIT per window. */
function allow(socket) {
  const now = Date.now();
  const m = socket.meta;
  if (!m.windowStart || now - m.windowStart > WINDOW_MS) {
    m.windowStart = now;
    m.count = 0;
  }
  m.count++;
  if (m.count > HARD_LIMIT) {
    socket.close(1008, 'rate_limited');
    return false;
  }
  return m.count <= SOFT_LIMIT;
}

export default async function presenceRoutes(app) {
  const { db, config, hub, presence } = app;

  hub.on('disconnect', (userId) => presence.clear(userId));

  hub.on('message', (socket, msg) => {
    if (!msg || typeof msg.type !== 'string' || !allow(socket)) return;
    const userId = socket.meta.userId;
    switch (msg.type) {
      case 'ping':
        hub.send(socket, { type: 'pong', t: Date.now() });
        break;
      case 'look': {
        const { x, y, z } = msg;
        if (![x, y, z].every(finite) || Math.abs(x) > BOUNDS.x || Math.abs(z) > BOUNDS.z || y < BOUNDS.yMin || y > BOUNDS.yMax) return;
        const look = { x: round(x), y: round(y), z: round(z) };
        presence.set(userId, { look });
        hub.broadcast({ type: 'look', userId, ...look }, userId);
        break;
      }
      case 'spot': {
        const spot = msg.spot ?? null;
        if (spot !== null && !SPOTS.includes(spot)) return;
        presence.set(userId, { spot, position: null });
        hub.broadcast({ type: 'presence.spot', userId, spot });
        break;
      }
      case 'walk': {
        const now = Date.now();
        if (now - (presence.lastWalk.get(userId) ?? 0) < 150) return;
        const current = startingPosition(db, userId, presence.byUser.get(userId));
        const position = current && walkStep(db, current, msg.dx, msg.dz);
        if (!position) {
          if (current) hub.send(socket, { type: 'walk.blocked' });
          return;
        }
        presence.lastWalk.set(userId, now);
        presence.set(userId, { spot: null, position });
        hub.broadcast({ type: 'presence.walk', userId, position });
        break;
      }
      case 'handshake': {
        const reject = (reason) => hub.send(socket, { type: 'handshake.rejected', reason });
        const targetId = msg.targetId;
        if (!Number.isSafeInteger(targetId) || targetId <= 0 || targetId === userId) return reject('invalid_target');
        const target = getUserById(db, targetId);
        if (!target || !target.is_active || !hub.isOnline(targetId)) return reject('offline');
        if (parsePreferences(target.preferences).handshakes === false) return reject('disabled');
        const from = startingPosition(db, userId, presence.byUser.get(userId));
        const to = startingPosition(db, targetId, presence.byUser.get(targetId));
        if (!from || !to || Math.hypot(from.x - to.x, from.z - to.z) > 3.5) return reject('too_far');
        const now = Date.now();
        if (now - (presence.lastHandshake.get(userId) ?? 0) < 5000 || now - (presence.lastHandshake.get(targetId) ?? 0) < 5000) return reject('slow_down');
        presence.lastHandshake.set(userId, now);
        presence.lastHandshake.set(targetId, now);
        hub.broadcast({ type: 'handshake', userId, targetId });
        break;
      }
      case 'wave': {
        const reject = (reason) => hub.send(socket, { type: 'handshake.rejected', reason });
        const targetId = msg.targetId;
        if (!Number.isSafeInteger(targetId) || targetId <= 0 || targetId === userId) return reject('invalid_target');
        const target = getUserById(db, targetId);
        if (!target || !target.is_active || !hub.isOnline(targetId)) return reject('offline');
        if (parsePreferences(target.preferences).handshakes === false) return reject('disabled');
        const from = startingPosition(db, userId, presence.byUser.get(userId));
        const to = startingPosition(db, targetId, presence.byUser.get(targetId));
        if (!from || !to || Math.hypot(from.x - to.x, from.z - to.z) > 10) return reject('too_far');
        const now = Date.now();
        if (now - (presence.lastWave.get(userId) ?? 0) < 3000) return reject('slow_down');
        presence.lastWave.set(userId, now);
        hub.broadcast({ type: 'wave', userId, targetId });
        break;
      }
      case 'interact': {
        const reject = (reason) => hub.send(socket, { type: 'interaction.rejected', reason });
        const action = msg.action;
        if (typeof action !== 'string' || !Object.hasOwn(AMENITIES, action)) return reject('invalid_target');
        const target = AMENITIES[action];
        const position = startingPosition(db, userId, presence.byUser.get(userId));
        if (!position) return reject('too_far');
        const now = Date.now();
        if (now - (presence.lastInteraction.get(userId) ?? 0) < 4000) return reject('slow_down');
        if (target.lockMs) {
          if ((presence.amenityLocks.get(action) ?? 0) > now) return reject('busy');
          presence.amenityLocks.set(action, now + target.lockMs);
        }
        presence.set(userId, { spot: null, position: target.stand });
        hub.broadcast({ type: 'presence.walk', userId, position: target.stand });
        presence.lastInteraction.set(userId, now);
        hub.broadcast({ type: 'presence.interaction', userId, action });
        break;
      }
      case 'activity': {
        const activity = msg.activity ?? null;
        if (activity !== null && !ACTIVITIES.includes(activity)) return;
        presence.set(userId, { activity });
        hub.sendToRoles(['admin'], { type: 'presence.activity', userId, activity });
        break;
      }
      default:
        break;
    }
  });

  app.get('/ws', {
    websocket: true,
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    // Reject before upgrade: cross-site WebSocket hijacking protection + auth.
    preValidation: async (req) => {
      const origin = req.headers.origin;
      if (!origin || !config.appOrigins.includes(origin)) throw new HttpError(403, 'bad_origin');
      if (!req.user) throw new HttpError(401, 'unauthorized');
      if (req.user.must_change_password) throw new HttpError(403, 'password_change_required');
      if (!req.user.onboarded) throw new HttpError(403, 'onboarding_required');
    },
  }, (socket, req) => {
    const user = req.user;
    hub.add(user, socket, hashToken(req.cookies[config.cookieName]));

    socket.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      hub.receive(socket, msg);
    });
    socket.on('close', () => hub.remove(socket));
    socket.on('error', () => hub.remove(socket));

    hub.send(socket, {
      type: 'hello',
      me: toMe(user),
      chair: getChairOf(db, user.id),
      online: hub.onlineIds(),
      settings: settingsForUser(getSettings(db), user),
    });
  });
}
