import { HttpError } from '../lib/http.js';
import { hashToken } from '../lib/crypto.js';
import { getSettings } from '../services/settings.js';
import { toMe, toPublicUser } from '../services/users.js';
import { getSeat } from '../services/classroom.js';

export default async function realtimeRoutes(app) {
  const { db, config, hub } = app;

  app.get('/ws', {
    websocket: true,
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    // Reject before upgrade: cross-site WebSocket hijacking protection + auth.
    preValidation: async (req, reply) => {
      const origin = req.headers.origin;
      if (!origin || !config.appOrigins.includes(origin)) throw new HttpError(403, 'bad_origin');
      if (!req.user) throw new HttpError(401, 'unauthorized');
      if (req.user.must_change_password) throw new HttpError(403, 'password_change_required');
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
      if (msg && msg.type === 'ping') hub.send(socket, { type: 'pong', t: Date.now() });
    });
    socket.on('close', () => hub.remove(socket));
    socket.on('error', () => hub.remove(socket));

    hub.send(socket, {
      type: 'hello',
      me: toMe(user),
      seat: getSeat(db, user.id),
      online: hub.onlineIds(),
      settings: getSettings(db),
      user: toPublicUser(user),
    });
  });
}
