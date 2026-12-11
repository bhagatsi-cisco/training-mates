import Fastify from 'fastify';
import helmet from '@fastify/helmet';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import websocket from '@fastify/websocket';
import { safeEqual } from './core/crypto.js';
import { HttpError } from './core/http.js';
import { Hub } from './core/realtime/hub.js';
import { getSession, isSessionValid, purgeExpiredSessions } from './modules/auth/sessions.js';
import { PresenceState } from './modules/presence/state.js';
import authRoutes from './modules/auth/routes.js';
import usersRoutes from './modules/users/routes.js';
import settingsRoutes from './modules/settings/routes.js';
import classroomRoutes from './modules/classroom/routes.js';
import chatRoutes from './modules/chat/routes.js';
import noticesRoutes from './modules/notices/routes.js';
import tasksRoutes from './modules/tasks/routes.js';
import kudosRoutes from './modules/kudos/routes.js';
import orgRoutes from './modules/org/routes.js';
import presenceRoutes from './modules/presence/routes.js';
import adminRoutes from './modules/admin/routes.js';
import quizzesRoutes from './modules/quizzes/routes.js';
import gamesRoutes from './modules/games/routes.js';
import helpRoutes from './modules/help/routes.js';
import collaborationRoutes from './modules/collaboration/routes.js';
import webRoutes from './modules/web/routes.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Feature modules, each an encapsulated Fastify plugin. Order only matters for `webRoutes` (last). */
const MODULES = [
  authRoutes, usersRoutes, settingsRoutes, classroomRoutes, chatRoutes, noticesRoutes,
  tasksRoutes, kudosRoutes, orgRoutes, presenceRoutes, quizzesRoutes, gamesRoutes, helpRoutes, collaborationRoutes, adminRoutes, webRoutes,
];

export async function buildApp({ db, config, logger = true }) {
  const app = Fastify({
    logger: logger && {
      level: config.logLevel,
      redact: ['req.headers.cookie', 'req.headers["x-csrf-token"]', 'res.headers["set-cookie"]'],
    },
    trustProxy: config.trustProxy,
    bodyLimit: 16 * 1024,
  });

  app.decorate('db', db);
  app.decorate('config', config);
  app.decorate('hub', new Hub({ log: app.log, isSessionValid: (hash) => isSessionValid(db, hash) }));
  app.decorate('presence', new PresenceState());
  app.decorateRequest('user', null);
  app.decorateRequest('session', null);

  await app.register(helmet, {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        ...(config.isProd ? { upgradeInsecureRequests: [] } : {}),
      },
    },
    hsts: config.isProd ? { maxAge: 31536000, includeSubDomains: true } : false,
    crossOriginEmbedderPolicy: false,
    referrerPolicy: { policy: 'same-origin' },
  });
  await app.register(cookie);
  await app.register(rateLimit, { global: true, max: 300, timeWindow: '1 minute' });
  await app.register(websocket, { options: { maxPayload: 2048 } });

  app.addHook('onRequest', async (req) => {
    const token = req.cookies[config.cookieName];
    if (!token) return;
    const found = getSession(db, config, token);
    if (found) {
      req.session = found.session;
      req.user = found.user;
    }
  });

  // CSRF: allow-listed Origin + per-session token in a custom header for every state-changing call.
  app.addHook('onRequest', async (req, reply) => {
    if (SAFE_METHODS.has(req.method)) return;
    const origin = req.headers.origin;
    if (origin && !config.appOrigins.includes(origin)) {
      reply.code(403).send({ error: 'bad_origin' });
      return reply;
    }
    if (req.routeOptions.config?.csrf === false || !req.session) return;
    const header = req.headers['x-csrf-token'];
    if (typeof header !== 'string' || !safeEqual(header, req.session.csrfToken)) {
      reply.code(403).send({ error: 'csrf_failed' });
      return reply;
    }
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof HttpError) {
      return reply.code(err.statusCode).send({ error: err.code, ...(err.details ? { details: err.details } : {}) });
    }
    if (err.statusCode && err.statusCode < 500) {
      return reply.code(err.statusCode).send({ error: err.statusCode === 429 ? 'rate_limited' : (err.code || 'bad_request').toLowerCase() });
    }
    req.log.error({ err }, 'unhandled error');
    return reply.code(500).send({ error: 'internal_error' });
  });

  app.setNotFoundHandler((req, reply) => reply.code(404).send({ error: 'not_found' }));

  app.get('/api/health', { config: { rateLimit: false } }, async () => ({ ok: true }));

  for (const mod of MODULES) await app.register(mod);

  purgeExpiredSessions(db);
  const purgeTimer = setInterval(() => purgeExpiredSessions(db), 60 * 60 * 1000);
  purgeTimer.unref();

  app.addHook('onClose', async () => {
    clearInterval(purgeTimer);
    app.hub.close();
  });

  return app;
}
