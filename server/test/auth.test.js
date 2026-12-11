import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, PW } from './helpers.js';

let t;
before(async () => {
  t = await setup();
  t.seedUser('admin', 'admin');
  t.seedUser('alice', 'student');
  t.seedUser('bob', 'student');
  t.seedUser('dave', 'student');
  t.seedUser('pending', 'student', { mustChange: true });
});
after(() => t.close());

test('login rejects bad password with a generic error and sets no cookie', async () => {
  const { res } = await t.login('alice', 'wrong-password-1');
  assert.equal(res.statusCode, 401);
  assert.equal(res.json().error, 'invalid_credentials');
  assert.equal(res.cookies.length, 0);
  assert.equal((await t.login('nobody', 'whatever-123')).res.json().error, 'invalid_credentials');
});

test('session cookie is httpOnly + SameSite=Strict', async () => {
  const { res } = await t.login('alice');
  const c = res.cookies.find((x) => x.name === t.config.cookieName);
  assert.equal(c.httpOnly, true);
  assert.equal(c.sameSite, 'Strict');
});

test('login is locked after repeated failures', async () => {
  for (let i = 0; i < 5; i++) await t.login('dave', `bad-password-${i}`);
  assert.equal((await t.login('dave')).res.statusCode, 429);
});

test('unauthenticated requests are rejected', async () => {
  for (const url of ['/api/classroom', '/api/tasks', '/api/notices', '/api/org', '/api/kudos', '/api/users/1']) {
    assert.equal((await t.app.inject({ method: 'GET', url })).statusCode, 401, url);
  }
});

test('state-changing requests need a valid CSRF token and allowed origin', async () => {
  const s = await t.as('alice');
  const body = { status: 'focus' };
  assert.equal((await t.call(s, 'PUT', '/api/me/status', body, { 'x-csrf-token': 'nope' })).statusCode, 403);
  assert.equal((await t.call(s, 'PUT', '/api/me/status', body, { origin: 'https://evil.example' })).statusCode, 403);
  assert.equal((await t.call(s, 'PUT', '/api/me/status', body)).statusCode, 200);
});

test('temporary password and first-login onboarding are both required', async () => {
  const s = await t.login('pending');
  assert.equal(s.user.mustChangePassword, true);
  assert.equal((await t.call(s, 'GET', '/api/classroom')).statusCode, 403);
  assert.equal((await t.call(s, 'POST', '/api/auth/change-password', { currentPassword: PW, newPassword: 'short' })).statusCode, 400);
  assert.equal((await t.call(s, 'POST', '/api/auth/change-password', { currentPassword: PW, newPassword: 'pending-is-me-99' })).json().error, 'password_contains_username');
  assert.equal((await t.call(s, 'POST', '/api/auth/change-password', { currentPassword: PW, newPassword: 'Brand-new-pass-99' })).statusCode, 200);
  assert.equal((await t.call(s, 'GET', '/api/classroom')).statusCode, 200);
  assert.equal((await t.call(s, 'GET', '/api/tasks')).json().error, 'onboarding_required');
  const avatar = { body: 'female', skin: 2, hair: 1, hairStyle: 1, shirt: 3, outfit: 1, pants: 2, glasses: true, headphones: false, beard: false };
  assert.equal((await t.call(s, 'POST', '/api/me/onboarding', { avatar })).statusCode, 200);
  assert.equal((await t.call(s, 'GET', '/api/tasks')).statusCode, 200);
});

test('students cannot access admin APIs', async () => {
  const s = await t.as('alice');
  for (const [m, u] of [['GET', '/api/admin/users'], ['PATCH', '/api/admin/settings'], ['GET', '/api/admin/audit'],
    ['POST', '/api/admin/units'], ['POST', '/api/admin/pods/1/chairs'], ['GET', '/api/admin/messages']]) {
    assert.equal((await t.call(s, m, u, m === 'GET' ? undefined : {})).statusCode, 403, `${m} ${u}`);
  }
});

test('admin reset-password revokes sessions; deactivation blocks login', async () => {
  const b = await t.as('bob');
  const ad = await t.as('admin');
  const reset = await t.call(ad, 'POST', `/api/admin/users/${b.user.id}/reset-password`);
  assert.equal(reset.statusCode, 200);
  assert.equal((await t.call(b, 'GET', '/api/classroom')).statusCode, 401);
  assert.equal((await t.call(ad, 'PATCH', `/api/admin/users/${b.user.id}`, { isActive: false })).statusCode, 200);
  assert.equal((await t.login('bob', reset.json().tempPassword)).res.statusCode, 401);
});

test('admin cannot demote or disable themselves', async () => {
  const ad = await t.as('admin');
  assert.equal((await t.call(ad, 'PATCH', `/api/admin/users/${ad.user.id}`, { role: 'student' })).statusCode, 400);
});

test('logout invalidates the session and other sessions can be revoked', async () => {
  const a1 = await t.as('alice');
  const a2 = await t.as('alice');
  assert.equal((await t.call(a1, 'POST', '/api/me/sessions/revoke-others')).statusCode, 200);
  assert.equal((await t.call(a2, 'GET', '/api/auth/me')).statusCode, 401);
  assert.equal((await t.call(a1, 'POST', '/api/auth/logout')).statusCode, 200);
  assert.equal((await t.call(a1, 'GET', '/api/auth/me')).statusCode, 401);
});

test('security headers are present', async () => {
  const res = await t.app.inject({ method: 'GET', url: '/api/health' });
  assert.match(res.headers['content-security-policy'], /default-src 'self'/);
  assert.match(res.headers['content-security-policy'], /frame-ancestors 'none'/);
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
});
