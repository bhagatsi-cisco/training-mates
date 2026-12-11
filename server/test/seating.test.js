import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.js';
import { migrate } from '../src/core/db/index.js';
import { PODS } from '../seed/roster.js';

let t;
let podA;
let podB;
let ids;
before(async () => {
  t = await setup();
  podA = t.pod('a', { chairs: 3, capacity: 4 });
  podB = t.pod('b', { chairs: 1, capacity: 4 });
  ids = {
    admin: t.seedUser('admin', 'admin').id,
    teacher: t.seedUser('teacher', 'instructor').id,
    alice: t.seedUser('alice', 'student').id,
    bob: t.seedUser('bob', 'student').id,
    carol: t.seedUser('carol', 'student').id,
  };
  t.seat(ids.alice, podA, 0);
  t.seat(ids.bob, podA, 1);
});
after(() => t.close());

test('pod label migration keeps existing members, chairs, and positions in place', async () => {
  const isolated = await setup();
  try {
    const alpha = isolated.pod('alpha');
    const gamma = isolated.pod('gamma');
    const alice = isolated.seedUser('roster.alice', 'student', { teamId: alpha });
    const bob = isolated.seedUser('roster.bob', 'student', { teamId: gamma });
    isolated.seat(alice.id, alpha, 0);
    isolated.seat(bob.id, gamma, 0);
    isolated.db.prepare("UPDATE pods SET name = 'Pod Alpha', pos_x = -13, pos_z = -6 WHERE id = ?").run(alpha);
    isolated.db.prepare("UPDATE pods SET name = 'Pod Gamma', pos_x = -13, pos_z = 8 WHERE id = ?").run(gamma);
    const before = isolated.db.prepare('SELECT id, pod_id, slot, occupant_id FROM chairs ORDER BY id').all();
    isolated.db.prepare("DELETE FROM schema_migrations WHERE version = '006_swap_pod_labels.sql'").run();
    migrate(isolated.db);
    assert.deepEqual(isolated.db.prepare('SELECT id, pod_id, slot, occupant_id FROM chairs ORDER BY id').all(), before);
    assert.deepEqual(isolated.db.prepare('SELECT slug, name, pos_x, pos_z FROM pods ORDER BY slug').all(), [
      { slug: 'alpha', name: 'Pod Gamma', pos_x: -13, pos_z: -6 },
      { slug: 'gamma', name: 'Pod Alpha', pos_x: -13, pos_z: 8 },
    ]);
    assert.equal(isolated.db.prepare('SELECT team_id FROM users WHERE id = ?').pluck().get(alice.id), alpha);
    assert.equal(isolated.db.prepare('SELECT team_id FROM users WHERE id = ?').pluck().get(bob.id), gamma);
    assert.equal(PODS.find((pod) => pod.slug === 'alpha').name, 'Pod Gamma');
    assert.equal(PODS.find((pod) => pod.slug === 'gamma').name, 'Pod Alpha');
  } finally {
    await isolated.close();
  }
});

test('login restores a home seat without displacing another user', async () => {
  const isolated = await setup();
  try {
    const home = isolated.pod('home', { chairs: 2, capacity: 4 });
    const away = isolated.pod('away', { chairs: 1, capacity: 4 });
    const alice = isolated.seedUser('home.alice', 'student', { teamId: home });
    const visitor = isolated.seedUser('home.visitor', 'student', { teamId: away });
    isolated.db.prepare('UPDATE users SET home_pod_id = ?, home_slot = 0 WHERE id = ?').run(home, alice.id);
    isolated.seat(alice.id, away, 0);
    isolated.seat(visitor.id, home, 0);
    assert.equal((await isolated.as('home.alice')).res.statusCode, 200);
    const chairs = isolated.db.prepare('SELECT pod_id, slot, occupant_id FROM chairs WHERE occupant_id IS NOT NULL').all();
    assert.deepEqual(chairs.find((chair) => chair.occupant_id === alice.id), { pod_id: home, slot: 1, occupant_id: alice.id });
    assert.deepEqual(chairs.find((chair) => chair.occupant_id === visitor.id), { pod_id: home, slot: 0, occupant_id: visitor.id });
  } finally {
    await isolated.close();
  }
});

test('a second login does not move a user who is already online', async () => {
  const isolated = await setup();
  try {
    const home = isolated.pod('home', { chairs: 1 });
    const away = isolated.pod('away', { chairs: 1 });
    const user = isolated.seedUser('online.user', 'student', { teamId: home });
    isolated.db.prepare('UPDATE users SET home_pod_id = ?, home_slot = 0 WHERE id = ?').run(home, user.id);
    isolated.seat(user.id, home, 0);
    const first = await isolated.as('online.user');
    const socket = await isolated.app.injectWS('/ws', { headers: { origin: 'http://localhost:5173', cookie: first.cookie } });
    isolated.db.prepare('UPDATE chairs SET occupant_id = NULL WHERE occupant_id = ?').run(user.id);
    isolated.seat(user.id, away, 0);
    await isolated.as('online.user');
    assert.equal(isolated.db.prepare('SELECT pod_id FROM chairs WHERE occupant_id = ?').pluck().get(user.id), away);
    socket.terminate();
  } finally {
    await isolated.close();
  }
});

test('login returns a carried chair to its empty home slot', async () => {
  const isolated = await setup();
  try {
    const home = isolated.pod('home', { chairs: 1, capacity: 4 });
    const away = isolated.pod('away', { chairs: 0, capacity: 4 });
    const user = isolated.seedUser('chair.owner', 'student', { teamId: home });
    isolated.db.prepare('UPDATE users SET home_pod_id = ?, home_slot = 0 WHERE id = ?').run(home, user.id);
    isolated.seat(user.id, home, 0);
    const chairId = isolated.db.prepare('SELECT id FROM chairs WHERE occupant_id = ?').pluck().get(user.id);
    isolated.db.prepare('UPDATE chairs SET pod_id = ?, slot = 1 WHERE id = ?').run(away, chairId);
    await isolated.as('chair.owner');
    assert.deepEqual(isolated.db.prepare('SELECT id, pod_id, slot, occupant_id FROM chairs WHERE id = ?').get(chairId),
      { id: chairId, pod_id: home, slot: 0, occupant_id: user.id });
  } finally {
    await isolated.close();
  }
});

test('a student without a seat can sit on an empty chair only', async () => {
  const c = await t.as('carol');
  const snap = (await t.call(c, 'GET', '/api/classroom')).json();
  assert.ok(!snap.chairs.some((ch) => ch.occupantId === ids.carol));
  assert.equal((await t.call(c, 'POST', '/api/seat', { podId: podA, slot: 1 })).json().error, 'seat_taken');
  assert.equal((await t.call(c, 'POST', '/api/seat', { podId: podA, slot: 3 })).json().error, 'no_chair_here');
  const ok = await t.call(c, 'POST', '/api/seat', { podId: podB, slot: 0 });
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.json().to.slot, 0);
});

test('carrying a chair moves it to a free slot; cannot carry without a chair or onto a chair', async () => {
  const b = await t.as('bob');
  assert.equal((await t.call(b, 'POST', '/api/seat', { podId: podB, slot: 0, carry: true })).json().error, 'slot_taken');
  const moved = await t.call(b, 'POST', '/api/seat', { podId: podB, slot: 2, carry: true });
  assert.equal(moved.statusCode, 200);
  assert.equal(moved.json().carried, true);
  assert.equal(moved.json().from.chairId, moved.json().to.chairId);
  const chairsA = t.db.prepare('SELECT COUNT(*) FROM chairs WHERE pod_id = ?').pluck().get(podA);
  assert.equal(chairsA, 2);
  assert.equal((await t.call(b, 'POST', '/api/seat', { podId: podB, slot: 3, carry: true })).statusCode, 200);
  assert.equal((await t.call(b, 'POST', '/api/seat', { podId: podB, slot: 2, carry: true })).statusCode, 200);
  assert.equal((await t.call(b, 'POST', '/api/seat', { podId: podB, slot: 3, carry: true })).statusCode, 200);
  const out = await t.call(b, 'POST', '/api/seat', { podId: podB, slot: 2, carry: true });
  assert.equal(out.statusCode, 429, 'cooldown applies');
});

test('a seated user can change destination before the previous walk finishes', async () => {
  const admin = await t.as('admin');
  const pod = t.pod('retarget', { chairs: 3 });
  assert.equal((await t.call(admin, 'POST', '/api/seat', { podId: pod, slot: 0 })).statusCode, 200);
  assert.equal((await t.call(admin, 'POST', '/api/seat', { podId: pod, slot: 1 })).statusCode, 200);
  assert.equal((await t.call(admin, 'POST', '/api/seat', { podId: pod, slot: 2 })).statusCode, 200);
  const chairs = (await t.call(admin, 'GET', '/api/classroom')).json().chairs.filter((chair) => chair.podId === pod);
  assert.equal(chairs.find((chair) => chair.occupantId === ids.admin).slot, 2);
  assert.equal(chairs.filter((chair) => chair.occupantId === ids.admin).length, 1);
});

test('slot outside table capacity is rejected', async () => {
  const a = await t.as('alice');
  assert.equal((await t.call(a, 'POST', '/api/seat', { podId: podA, slot: 9 })).json().error, 'invalid_slot');
});

test('admin can toggle seat changes and chair carrying', async () => {
  const teacher = await t.as('teacher');
  const staffPod = t.pod('staff-seat', { chairs: 1 });
  assert.equal((await t.call(teacher, 'POST', '/api/seat', { podId: staffPod, slot: 0 })).statusCode, 200);
  const ad = await t.as('admin');
  await t.call(ad, 'PATCH', '/api/admin/settings', { chairCarryEnabled: false });
  const a = await t.as('alice');
  assert.equal((await t.call(a, 'POST', '/api/seat', { podId: podA, slot: 3, carry: true })).json().error, 'chair_carry_disabled');
  await t.call(ad, 'PATCH', '/api/admin/settings', { chairCarryEnabled: true });
});

test('admin can sit in the classroom and remains an admin', async () => {
  const admin = await t.as('admin');
  const pod = t.pod('admin-seat', { chairs: 1 });
  const response = await t.call(admin, 'POST', '/api/seat', { podId: pod, slot: 0 });
  assert.equal(response.statusCode, 200);
  assert.equal((await t.call(admin, 'GET', '/api/classroom')).json().chairs.find((chair) => chair.podId === pod).occupantId, ids.admin);
  assert.equal((await t.call(admin, 'GET', '/api/admin/overview')).statusCode, 200);
});

test('admin manages chairs: add to free slot, cannot remove an occupied chair', async () => {
  const ad = await t.as('admin');
  assert.equal((await t.call(ad, 'POST', `/api/admin/pods/${podA}/chairs`, { slot: 3 })).statusCode, 200);
  const occupied = t.db.prepare('SELECT id FROM chairs WHERE occupant_id = ?').pluck().get(ids.alice);
  assert.equal((await t.call(ad, 'DELETE', `/api/admin/chairs/${occupied}`)).json().error, 'chair_occupied');
});

test('admin can expand a pod one slot at a time up to the room limit', async () => {
  const ad = await t.as('admin');
  const before = (await t.call(ad, 'GET', '/api/admin/pods')).json().pods.find((p) => p.id === podA);
  assert.equal(before.capacity, 4);
  assert.equal((await t.call(ad, 'POST', `/api/admin/pods/${podA}/chairs`, { slot: 5 })).json().error, 'invalid_slot');
  assert.equal((await t.call(ad, 'POST', `/api/admin/pods/${podA}/chairs`, { slot: 4 })).statusCode, 200);
  const after = (await t.call(ad, 'GET', '/api/admin/pods')).json().pods.find((p) => p.id === podA);
  assert.equal(after.capacity, 5);
  assert.equal(after.maxSlots, 32);
  assert.equal((await t.call(ad, 'POST', `/api/admin/pods/${podA}/chairs`, { slot: 32 })).statusCode, 400);
});

test('admin-created students need a home team and are seated automatically', async () => {
  const ad = await t.as('admin');
  const noTeam = await t.call(ad, 'POST', '/api/admin/users', {
    username: 'new.student', displayName: 'New Student', role: 'student',
  });
  assert.equal(noTeam.json().error, 'team_required');

  const joinPod = t.pod('join', { chairs: 2, capacity: 2 });
  const memberA = t.seedUser('membera', 'student', { teamId: joinPod });
  const memberB = t.seedUser('memberb', 'student', { teamId: joinPod });
  t.seat(memberA.id, joinPod, 0);
  t.seat(memberB.id, joinPod, 1);
  const created = await t.call(ad, 'POST', '/api/admin/users', {
    username: 'new.student', displayName: 'New Student', role: 'student', teamId: joinPod,
  });
  assert.equal(created.statusCode, 200);
  assert.equal(created.json().user.mustChangePassword, true);
  assert.equal(created.json().user.onboarded, false);
  assert.equal(created.json().user.tempPassword, undefined);
  assert.match(created.json().tempPassword, /^[A-Za-z0-9]{14}$/);
  const userId = created.json().user.id;
  const chair = t.db.prepare('SELECT pod_id AS podId, slot FROM chairs WHERE occupant_id = ?').get(userId);
  assert.equal(chair.podId, joinPod);
  assert.equal(t.db.prepare('SELECT chair_slots FROM pods WHERE id = ?').pluck().get(joinPod), 3);
  const firstLogin = await t.login('new.student', created.json().tempPassword);
  assert.equal(firstLogin.res.statusCode, 200);
  assert.equal(firstLogin.user.mustChangePassword, true);
  assert.equal((await t.call(firstLogin, 'GET', '/api/admin/users')).json().error, 'password_change_required');
  const directory = (await t.call(ad, 'GET', '/api/admin/users')).json().users;
  assert.equal(directory.find((user) => user.id === userId).tempPassword, undefined);
});
