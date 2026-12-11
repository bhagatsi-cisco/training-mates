import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.js';

let t;
let podA;
let podB;
let ids;
before(async () => {
  t = await setup();
  podA = t.pod('a');
  podB = t.pod('b');
  ids = {
    admin: t.seedUser('admin', 'admin').id,
    teacher: t.seedUser('teacher', 'instructor').id,
    alice: t.seedUser('alice', 'student').id,
    bob: t.seedUser('bob', 'student').id,
    carol: t.seedUser('carol', 'student').id,
  };
  t.seat(ids.alice, podA, 0);
  t.seat(ids.bob, podA, 1);
  t.seat(ids.carol, podB, 0);
});
after(() => t.close());

test('table chat is private to the people at that table', async () => {
  const a = await t.as('alice');
  assert.equal((await t.call(a, 'POST', '/api/chat/messages', { channel: 'pod', body: 'secret pod A' })).statusCode, 200);
  const c = await t.as('carol');
  assert.equal((await t.call(c, 'GET', `/api/chat/history?channel=pod&podId=${podA}`)).statusCode, 403);
  assert.equal((await t.call(c, 'POST', '/api/chat/messages', { channel: 'pod', podId: podA, body: 'spy' })).statusCode, 403);
  const b = await t.as('bob');
  assert.ok((await t.call(b, 'GET', '/api/chat/history?channel=pod')).json().messages.some((m) => m.body === 'secret pod A'));
});

test('direct messages are only visible to the two participants (not even admin moderation)', async () => {
  const a = await t.as('alice');
  await t.call(a, 'POST', '/api/chat/messages', { channel: 'dm', peerId: ids.bob, body: 'just for bob' });
  const b = await t.as('bob');
  assert.ok((await t.call(b, 'GET', `/api/chat/history?channel=dm&peerId=${ids.alice}`)).json().messages.some((m) => m.body === 'just for bob'));
  const c = await t.as('carol');
  assert.ok(!(await t.call(c, 'GET', `/api/chat/history?channel=dm&peerId=${ids.alice}`)).json().messages.some((m) => m.body === 'just for bob'));
  const ad = await t.as('admin');
  assert.ok(!(await t.call(ad, 'GET', '/api/admin/messages')).json().messages.some((m) => m.body === 'just for bob'));
});

test('announcements channel: open to all by default, staff-only when restricted', async () => {
  const a = await t.as('alice');
  assert.equal((await t.call(a, 'POST', '/api/chat/messages', { channel: 'announcements', body: 'question!' })).statusCode, 200);
  const ad = await t.as('admin');
  await t.call(ad, 'PATCH', '/api/admin/settings', { announcementsOpenToAll: false });
  assert.equal((await t.call(a, 'POST', '/api/chat/messages', { channel: 'announcements', body: 'again' })).json().error, 'announcements_staff_only');
  const teacher = await t.as('teacher');
  assert.equal((await t.call(teacher, 'POST', '/api/chat/messages', { channel: 'announcements', body: 'Quiz at 3' })).statusCode, 200);
  assert.equal((await t.call(a, 'GET', '/api/chat/history?channel=announcements')).json().messages.length, 2);
  await t.call(ad, 'PATCH', '/api/admin/settings', { announcementsOpenToAll: true });
});

test('chat input is validated and sanitised; unknown fields rejected', async () => {
  const a = await t.as('alice');
  assert.equal((await t.call(a, 'POST', '/api/chat/messages', { channel: 'global', body: '   \u200b ' })).statusCode, 400);
  assert.equal((await t.call(a, 'POST', '/api/chat/messages', { channel: 'global', body: 'x', senderId: ids.admin })).statusCode, 400);
});

test('instructor can moderate public messages; students cannot', async () => {
  const a = await t.as('alice');
  const { message } = (await t.call(a, 'POST', '/api/chat/messages', { channel: 'global', body: 'oops' })).json();
  assert.equal((await t.call(a, 'DELETE', `/api/chat/messages/${message.id}`)).statusCode, 403);
  const teacher = await t.as('teacher');
  assert.equal((await t.call(teacher, 'DELETE', `/api/chat/messages/${message.id}`)).statusCode, 200);
});
