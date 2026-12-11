import path from 'node:path';
import { fileURLToPath } from 'node:url';

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const repoRoot = path.resolve(serverRoot, '..');

export function loadConfig(env = process.env) {
  const isProd = env.NODE_ENV === 'production';
  const appOrigins = (env.APP_ORIGIN || 'http://localhost:5173,http://localhost:8080')
    .split(',')
    .map((s) => s.trim().replace(/\/$/, ''))
    .filter(Boolean);

  if (isProd && !env.APP_ORIGIN) {
    throw new Error('APP_ORIGIN must be set in production (e.g. https://training-mates.example.com)');
  }
  if (isProd && appOrigins.some((o) => !o.startsWith('https://'))) {
    throw new Error('APP_ORIGIN must use https:// in production');
  }

  const databasePath = env.DATABASE_PATH || path.join(serverRoot, 'data', 'training-mates.db');

  return {
    isProd,
    port: Number(env.PORT || 8080),
    host: env.HOST || '127.0.0.1',
    logLevel: env.LOG_LEVEL || (isProd ? 'info' : 'debug'),
    databasePath,
    dataDir: path.dirname(databasePath),
    webDist: env.WEB_DIST || path.join(repoRoot, 'web', 'dist'),
    appOrigins,
    trustProxy: env.TRUST_PROXY === 'true',
    ai: { apiKey: env.GROQ_API_KEY || '', model: env.GROQ_MODEL || '' },
    loginRateMax: Number(env.LOGIN_RATE_MAX || 10),
    // __Host- prefix forces Secure, Path=/ and no Domain: cookie can't be set by subdomains.
    cookieName: isProd ? '__Host-tm_session' : 'tm_session',
    cookieSecure: isProd,
    sessionIdleMs: 12 * 60 * 60 * 1000,
    sessionAbsoluteMs: 7 * 24 * 60 * 60 * 1000,
  };
}
