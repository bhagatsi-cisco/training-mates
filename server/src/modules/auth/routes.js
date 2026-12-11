import { z } from 'zod';
import { parse, HttpError, SlidingLimiter } from '../../core/http.js';
import { hashPassword, verifyPassword, DUMMY_HASH } from '../../core/crypto.js';
import { requireUser } from '../../core/guards.js';
import { audit } from '../../core/audit.js';
import { createSession, deleteSession, revokeUserSessions } from './sessions.js';
import { getUserByUsername, toMe } from '../users/service.js';
import { restoreHomeSeat } from '../classroom/service.js';

const loginSchema = z.strictObject({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(128),
});

export const newPasswordSchema = z.string()
  .min(10, 'Password must be at least 10 characters')
  .max(128)
  .refine((p) => /[a-z]/i.test(p) && /\d/.test(p), 'Password must contain letters and numbers');

const changeSchema = z.strictObject({
  currentPassword: z.string().min(1).max(128),
  newPassword: newPasswordSchema,
});

// 5 failed attempts per username per 15 minutes, regardless of whether the account exists.
const failures = new SlidingLimiter({ max: 5, windowMs: 15 * 60 * 1000 });

export function cookieOptions(config) {
  return {
    path: '/',
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'strict',
    maxAge: Math.floor(config.sessionAbsoluteMs / 1000),
  };
}

export default async function authRoutes(app) {
  const { db, config, hub } = app;

  app.post('/api/auth/login', {
    config: { csrf: false, rateLimit: { max: config.loginRateMax, timeWindow: '1 minute' } },
  }, async (req, reply) => {
    const { username, password } = parse(loginSchema, req.body);
    const key = username.toLowerCase();
    if (failures.count(key) >= 5) throw new HttpError(429, 'too_many_attempts');

    const user = getUserByUsername(db, key);
    const ok = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH);
    if (!user || !ok || !user.is_active) {
      failures.hit(key);
      audit(db, { actorId: user?.id ?? null, action: 'auth.login_failed', target: key.slice(0, 64), ip: req.ip });
      throw new HttpError(401, 'invalid_credentials');
    }
    failures.reset(key);

    if (!hub.isOnline(user.id)) {
      const move = restoreHomeSeat(db, user);
      if (move) hub.broadcast({ type: 'seat.moved', userId: user.id, ...move });
    }

    if (req.session) deleteSession(db, req.session.id);
    const { token, csrfToken } = createSession(db, config, user.id, { ip: req.ip, userAgent: req.headers['user-agent'] });
    db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(Date.now(), user.id);
    audit(db, { actorId: user.id, action: 'auth.login', ip: req.ip });

    reply.setCookie(config.cookieName, token, cookieOptions(config));
    return { user: toMe(user), csrfToken };
  });

  app.post('/api/auth/logout', async (req, reply) => {
    if (req.session) {
      deleteSession(db, req.session.id);
      hub.disconnectSession(req.session.tokenHash);
      audit(db, { actorId: req.user.id, action: 'auth.logout', ip: req.ip });
    }
    reply.clearCookie(config.cookieName, { path: '/' });
    return { ok: true };
  });

  app.get('/api/auth/me', {
    preHandler: requireUser,
    config: { allowPendingPasswordChange: true, allowPendingOnboarding: true },
  }, async (req) => ({ user: toMe(req.user), csrfToken: req.session.csrfToken }));

  app.post('/api/auth/change-password', {
    preHandler: requireUser,
    config: { allowPendingPasswordChange: true, allowPendingOnboarding: true, rateLimit: { max: 10, timeWindow: '1 minute' } },
  }, async (req) => {
    const { currentPassword, newPassword } = parse(changeSchema, req.body);
    if (!(await verifyPassword(currentPassword, req.user.password_hash))) {
      throw new HttpError(400, 'wrong_current_password');
    }
    if (newPassword === currentPassword) throw new HttpError(400, 'password_unchanged');
    if (newPassword.toLowerCase().includes(req.user.username.toLowerCase())) {
      throw new HttpError(400, 'password_contains_username');
    }
    db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?')
      .run(await hashPassword(newPassword), req.user.id);
    revokeUserSessions(db, req.user.id, req.session.id);
    audit(db, { actorId: req.user.id, action: 'auth.password_changed', ip: req.ip });
    return { ok: true };
  });
}
