import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { openDb } from '../src/db/index.js';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/lib/crypto.js';
import { createUser } from '../src/services/users.js';

const ORIGIN = 'http://localhost:5173';
const config = { ...loadConfig({}), webDist: '/nonexistent', loginRateMax: 1000 };
let app;
let db;
const PW = 'Correct-horse-42';

async function seedUser(username, role, { mustChange = false } = {}) {
  const u = createUser(db, { username, displayName: username.toUpperCase(), role, passwordHash: await hashPassword(PW) });
  if (!mustChange) db.prepare('UPDATE users SET must_change_password = 0 WHERE id = ?').run(u.id);
  return u;
}

async function login(username, password = PW) {
  const res = await app.inject({ method: 'POST', url: '/api/auth/login', headers: { origin: ORIGIN }, payload: { username, password } });
  if (res.statusCode !== 200) return { res };
  const cookie = res.cookies.find((c) => c.name === config.cookieName);
  return { res, cookie: `${cookie.name}=${cookie.value}`, csrf: res.json().csrfToken, user: res.json().user };
}

function call(s, method, url, payload, extra = {}) {
  return app.inject({
    method, url, payload,
    headers: { origin: ORIGIN, cookie: s.cookie, 'x-csrf-token': s.csrf, ...extra },
  });
}

let admin, alice, bob, carol, pending, podA, podB;

before(async () => {
  db = openDb(':memory:');
  app = await buildApp({ db, config, logger: false });
  admin = await seedUser('admin', 'admin');
  alice = await seedUser('alice', 'student');
  bob = await seedUser('bob', 'student');
  carol = await seedUser('carol', 'student');
  pending = await seedUser('pending', 'student', { mustChange: true });
  await seedUser('dave', 'student');
  const ins = db.prepare('INSERT INTO pods (slug, name, color, pos_x, pos_z, capacity) VALUES (?, ?, ?, 0, 0, 3)');
  podA = ins.run('a', 'Pod A', '#ffffff').lastInsertRowid;
  podB = ins.run('b', 'Pod B', '#000000').lastInsertRowid;
  const seat = db.prepare('INSERT INTO seats (user_id, pod_id, seat_index, updated_at) VALUES (?, ?, ?, 0)');
  seat.run(alice.id, podA, 0);
  seat.run(bob.id, podA, 1);
  seat.run(carol.id, podB, 0);
});

after(async () => {
  await app.close();
  db.close();
});

test('login rejects bad password with a generic error and sets no cookie', async () => {
  const { res } = await login('alice', 'wrong-password-1');
  assert.equal(res.statusCode, 401);
  assert.equal(res.json().error, 'invalid_credentials');
  assert.equal(res.cookies.length, 0);
  const unknown = await login('nobody', 'whatever-123');
  assert.equal(unknown.res.json().error, 'invalid_credentials');
});

test('session cookie is httpOnly + SameSite=Strict', async () => {
  const { res } = await login('alice');
  const c = res.cookies.find((x) => x.name === config.cookieName);
  assert.equal(c.httpOnly, true);
  assert.equal(c.sameSite, 'Strict');
});

test('login is locked after repeated failures', async () => {
  for (let i = 0; i < 5; i++) await login('dave', `bad-password-${i}`);
  const { res } = await login('dave');
  assert.equal(res.statusCode, 429);
});

test('unauthenticated requests are rejected', async () => {
  const res = await app.inject({ method: 'GET', url: '/api/classroom' });
  assert.equal(res.statusCode, 401);
});

test('state-changing requests need a valid CSRF token and allowed origin', async () => {
  const s = await login('alice');
  const noCsrf = await call(s, 'POST', '/api/chat/messages', { channel: 'global', body: 'hi' }, { 'x-csrf-token': 'nope' });
  assert.equal(noCsrf.statusCode, 403);
  const badOrigin = await call(s, 'POST', '/api/chat/messages', { channel: 'global', body: 'hi' }, { origin: 'https://evil.example' });
  assert.equal(badOrigin.statusCode, 403);
  const ok = await call(s, 'POST', '/api/chat/messages', { channel: 'global', body: 'hi' });
  assert.equal(ok.statusCode, 200);
});

test('users with a temporary password must change it before using the app', async () => {
  const s = await login('pending');
  assert.equal(s.user.mustChangePassword, true);
  assert.equal((await call(s, 'GET', '/api/classroom')).statusCode, 403);
  const weak = await call(s, 'POST', '/api/auth/change-password', { currentPassword: PW, newPassword: 'short' });
  assert.equal(weak.statusCode, 400);
  const changed = await call(s, 'POST', '/api/auth/change-password', { currentPassword: PW, newPassword: 'Brand-new-pass-99' });
  assert.equal(changed.statusCode, 200);
  assert.equal((await call(s, 'GET', '/api/classroom')).statusCode, 200);
});

test('students cannot access admin APIs', async () => {
  const s = await login('alice');
  for (const [m, u] of [['GET', '/api/admin/users'], ['PATCH', '/api/admin/settings'], ['GET', '/api/admin/audit']]) {
    const res = await call(s, m, u, m === 'GET' ? undefined : {});
    assert.equal(res.statusCode, 403, `${m} ${u}`);
  }
});

test('table chat is private to the table', async () => {
  const a = await login('alice');
  const sent = await call(a, 'POST', '/api/chat/messages', { channel: 'pod', body: 'secret pod A' });
  assert.equal(sent.statusCode, 200);
  assert.equal(sent.json().message.podId, podA);

  const outsider = await loginFresh('carol');
  const spoof = await call(outsider, 'GET', `/api/chat/history?channel=pod&podId=${podA}`);
  assert.equal(spoof.statusCode, 403);
  const own = await call(outsider, 'GET', '/api/chat/history?channel=pod');
  assert.ok(own.json().messages.every((m) => m.podId === podB));

  const b = await login('bob');
  const bobView = await call(b, 'GET', '/api/chat/history?channel=pod');
  assert.ok(bobView.json().messages.some((m) => m.body === 'secret pod A'));
});

test('direct messages are only visible to the two participants', async () => {
  const a = await login('alice');
  await call(a, 'POST', '/api/chat/messages', { channel: 'dm', peerId: bob.id, body: 'just for bob' });
  const b = await login('bob');
  const bobView = await call(b, 'GET', `/api/chat/history?channel=dm&peerId=${alice.id}`);
  assert.ok(bobView.json().messages.some((m) => m.body === 'just for bob'));
  const c = await loginFresh('carol');
  const carolView = await call(c, 'GET', `/api/chat/history?channel=dm&peerId=${alice.id}`);
  assert.ok(!carolView.json().messages.some((m) => m.body === 'just for bob'));
});

test('chat input is validated and sanitised', async () => {
  const a = await login('alice');
  const empty = await call(a, 'POST', '/api/chat/messages', { channel: 'global', body: '   \u200b ' });
  assert.equal(empty.statusCode, 400);
  const extra = await call(a, 'POST', '/api/chat/messages', { channel: 'global', body: 'x', senderId: admin.id });
  assert.equal(extra.statusCode, 400);
});

test('seat moves: free seat works, taken seat is rejected, cooldown applies', async () => {
  const a = await login('alice');
  const taken = await call(a, 'POST', '/api/seat', { podId: podA, seatIndex: 1 });
  assert.equal(taken.statusCode, 409);
  const moved = await call(a, 'POST', '/api/seat', { podId: podB, seatIndex: 2 });
  assert.equal(moved.statusCode, 200);
  assert.deepEqual(moved.json().to, { podId: podB, seatIndex: 2 });
  const tooFast = await call(a, 'POST', '/api/seat', { podId: podB, seatIndex: 1 });
  assert.equal(tooFast.statusCode, 429);
  const outOfRange = await call(await login('bob'), 'POST', '/api/seat', { podId: podB, seatIndex: 9 });
  assert.equal(outOfRange.statusCode, 400);
});

test('admin can disable seat changes and students are blocked', async () => {
  const ad = await login('admin');
  assert.equal((await call(ad, 'PATCH', '/api/admin/settings', { seatChangeEnabled: false })).statusCode, 200);
  const b = await login('bob');
  const res = await call(b, 'POST', '/api/seat', { podId: podA, seatIndex: 2 });
  assert.equal(res.json().error, 'seat_change_disabled');
  await call(ad, 'PATCH', '/api/admin/settings', { seatChangeEnabled: true });
});

test('admin reset-password revokes sessions; deactivation blocks login', async () => {
  const b = await login('bob');
  const ad = await login('admin');
  const reset = await call(ad, 'POST', `/api/admin/users/${bob.id}/reset-password`);
  assert.equal(reset.statusCode, 200);
  assert.ok(reset.json().tempPassword.length >= 12);
  assert.equal((await call(b, 'GET', '/api/classroom')).statusCode, 401);

  const deact = await call(ad, 'PATCH', `/api/admin/users/${bob.id}`, { isActive: false });
  assert.equal(deact.statusCode, 200);
  const { res } = await login('bob', reset.json().tempPassword);
  assert.equal(res.statusCode, 401);
});

test('admin cannot demote or disable themselves', async () => {
  const ad = await login('admin');
  const res = await call(ad, 'PATCH', `/api/admin/users/${admin.id}`, { role: 'student' });
  assert.equal(res.statusCode, 400);
});

test('logout invalidates the session server-side', async () => {
  const a = await login('alice');
  assert.equal((await call(a, 'POST', '/api/auth/logout')).statusCode, 200);
  assert.equal((await call(a, 'GET', '/api/auth/me')).statusCode, 401);
});

test('security headers are present', async () => {
  const res = await app.inject({ method: 'GET', url: '/api/health' });
  assert.match(res.headers['content-security-policy'], /default-src 'self'/);
  assert.match(res.headers['content-security-policy'], /frame-ancestors 'none'/);
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
});

async function loginFresh(username) {
  const s = await login(username);
  assert.equal(s.res.statusCode, 200, `login ${username}`);
  return s;
}
