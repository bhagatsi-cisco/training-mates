import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, ORIGIN } from './helpers.js';
import { walkStep, startingPosition } from '../src/modules/presence/movement.js';
import { DEFAULT_AVATAR } from '../src/modules/users/service.js';

let t;
before(async () => {
  t = await setup();
  t.seedUser('alice', 'student');
  t.seedUser('bob', 'student');
  t.seedUser('admin', 'admin');
  await t.app.ready();
});
after(() => t.close());

const nextMessage = (ws, type) => new Promise((resolve) => {
  const onMsg = (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.type === type) {
      ws.off('message', onMsg);
      resolve(m);
    }
  };
  ws.on('message', onMsg);
});

test('websocket rejects foreign origins and anonymous users', async () => {
  await assert.rejects(t.app.injectWS('/ws', { headers: { origin: 'https://evil.example' } }));
  await assert.rejects(t.app.injectWS('/ws', { headers: { origin: ORIGIN } }));
});

test('websocket rejects students who have not finished onboarding', async () => {
  t.db.prepare('UPDATE users SET onboarded = 0 WHERE username = ?').run('alice');
  const alice = await t.as('alice');
  await assert.rejects(t.app.injectWS('/ws', { headers: { origin: ORIGIN, cookie: alice.cookie } }));
  t.db.prepare('UPDATE users SET onboarded = 1 WHERE username = ?').run('alice');
});

test('admin completes character setup before admin APIs and realtime access', async () => {
  const isolated = await setup();
  try {
    const user = isolated.seedUser('new.admin', 'admin');
    isolated.db.prepare('UPDATE users SET onboarded = 0 WHERE id = ?').run(user.id);
    const admin = await isolated.as('new.admin');
    assert.equal((await isolated.call(admin, 'GET', '/api/admin/overview')).json().error, 'onboarding_required');
    await assert.rejects(isolated.app.injectWS('/ws', { headers: { origin: ORIGIN, cookie: admin.cookie } }));
    assert.equal((await isolated.call(admin, 'POST', '/api/me/onboarding', { avatar: DEFAULT_AVATAR })).statusCode, 200);
    assert.equal((await isolated.call(admin, 'GET', '/api/admin/overview')).statusCode, 200);
    const socket = await isolated.app.injectWS('/ws', { headers: { origin: ORIGIN, cookie: admin.cookie } });
    socket.terminate();
  } finally {
    await isolated.close();
  }
});

test('look/spot messages are validated and relayed to others only', async () => {
  const a = await t.as('alice');
  const b = await t.as('bob');
  const wsB = await t.app.injectWS('/ws', { headers: { origin: ORIGIN, cookie: b.cookie } });
  const wsA = await t.app.injectWS('/ws', { headers: { origin: ORIGIN, cookie: a.cookie } });

  const look = nextMessage(wsB, 'look');
  wsA.send(JSON.stringify({ type: 'look', x: 1e9, y: 0, z: 0 }));
  wsA.send(JSON.stringify({ type: 'look', x: 1.234, y: 2, z: -3 }));
  const got = await look;
  assert.equal(got.userId, a.user.id);
  assert.equal(got.x, 1.23);

  const spot = nextMessage(wsB, 'presence.spot');
  wsA.send(JSON.stringify({ type: 'spot', spot: '<script>' }));
  wsA.send(JSON.stringify({ type: 'spot', spot: 'notice' }));
  assert.equal((await spot).spot, 'notice');

  const snap = (await t.call(b, 'GET', '/api/classroom')).json();
  assert.deepEqual(snap.presence.find((p) => p.userId === a.user.id)?.spot, 'notice');
  assert.deepEqual(snap.presence.find((p) => p.userId === a.user.id)?.look, { x: 1.23, y: 2, z: -3 });
  const screenSpot = nextMessage(wsB, 'presence.spot');
  wsA.send(JSON.stringify({ type: 'spot', spot: 'screenCenter' }));
  assert.equal((await screenSpot).spot, 'screenCenter');
  const commonsSpot = nextMessage(wsB, 'presence.spot');
  wsA.send(JSON.stringify({ type: 'spot', spot: 'commons' }));
  assert.equal((await commonsSpot).spot, 'commons');
  wsA.terminate();
  wsB.terminate();
});

test('activity events and snapshot details are restricted to admins', async () => {
  const alice = await t.as('alice');
  const bob = await t.as('bob');
  const admin = await t.as('admin');
  const wsBob = await t.app.injectWS('/ws', { headers: { origin: ORIGIN, cookie: bob.cookie } });
  const wsAdmin = await t.app.injectWS('/ws', { headers: { origin: ORIGIN, cookie: admin.cookie } });
  const wsAlice = await t.app.injectWS('/ws', { headers: { origin: ORIGIN, cookie: alice.cookie } });
  const received = [];
  wsBob.on('message', (raw) => received.push(JSON.parse(raw.toString()).type));
  const adminActivity = nextMessage(wsAdmin, 'presence.activity');
  wsAlice.send(JSON.stringify({ type: 'activity', activity: 'typing' }));
  assert.equal((await adminActivity).activity, 'typing');
  const snapshot = (await t.call(bob, 'GET', '/api/classroom')).json();
  assert.equal('activity' in snapshot.presence.find((entry) => entry.userId === alice.user.id), false);
  assert.deepEqual(snapshot.stats, {});
  assert.equal('activityPanelEnabled' in snapshot.settings, false);
  const adminSnapshot = (await t.call(admin, 'GET', '/api/classroom')).json();
  assert.equal('activityPanelEnabled' in adminSnapshot.settings, true);
  assert.equal(adminSnapshot.presence.find((entry) => entry.userId === alice.user.id).activity, 'typing');
  assert.equal(received.includes('presence.activity'), false);
  wsAlice.terminate();
  wsBob.terminate();
  wsAdmin.terminate();
});

test('a live socket stops receiving admin activity after its user is demoted', async () => {
  const isolated = await setup();
  try {
    const podId = isolated.pod('role-change');
    const demotedId = isolated.seedUser('admin-a', 'admin').id;
    isolated.seedUser('admin-b', 'admin');
    const demoted = await isolated.as('admin-a');
    const admin = await isolated.as('admin-b');
    const wsDemoted = await isolated.app.injectWS('/ws', { headers: { origin: ORIGIN, cookie: demoted.cookie } });
    const wsAdmin = await isolated.app.injectWS('/ws', { headers: { origin: ORIGIN, cookie: admin.cookie } });
    const demotedEvents = [];
    wsDemoted.on('message', (raw) => demotedEvents.push(JSON.parse(raw.toString()).type));

    const beforeDemotion = nextMessage(wsDemoted, 'presence.activity');
    wsDemoted.send(JSON.stringify({ type: 'activity', activity: 'typing' }));
    assert.equal((await beforeDemotion).activity, 'typing');
    const changed = await isolated.call(admin, 'PATCH', `/api/admin/users/${demotedId}`, { role: 'student', teamId: podId });
    assert.equal(changed.statusCode, 200);

    const remainingAdminEvent = nextMessage(wsAdmin, 'presence.activity');
    wsDemoted.send(JSON.stringify({ type: 'activity', activity: 'reading' }));
    assert.equal((await remainingAdminEvent).activity, 'reading');
    assert.equal(demotedEvents.filter((type) => type === 'presence.activity').length, 1);
    wsDemoted.terminate();
    wsAdmin.terminate();
  } finally {
    await isolated.close();
  }
});

test('settings updates hide admin activity controls from non-admin sockets', async () => {
  const isolated = await setup();
  try {
    isolated.seedUser('alice', 'student');
    isolated.seedUser('admin', 'admin');
    const alice = await isolated.as('alice');
    const admin = await isolated.as('admin');
    const wsAlice = await isolated.app.injectWS('/ws', { headers: { origin: ORIGIN, cookie: alice.cookie } });
    const wsAdmin = await isolated.app.injectWS('/ws', { headers: { origin: ORIGIN, cookie: admin.cookie } });
    const studentEvent = nextMessage(wsAlice, 'settings.updated');
    const adminEvent = nextMessage(wsAdmin, 'settings.updated');
    assert.equal((await isolated.call(admin, 'PATCH', '/api/admin/settings', { activityPanelEnabled: false })).statusCode, 200);
    assert.equal('activityPanelEnabled' in (await studentEvent).settings, false);
    assert.equal((await adminEvent).settings.activityPanelEnabled, false);
    wsAlice.terminate();
    wsAdmin.terminate();
  } finally {
    await isolated.close();
  }
});

test('walking is validated, broadcast to both users, and included in snapshots', async () => {
  const alice = await t.as('alice');
  const bob = await t.as('bob');
  const wsBob = await t.app.injectWS('/ws', { headers: { origin: ORIGIN, cookie: bob.cookie } });
  const wsAlice = await t.app.injectWS('/ws', { headers: { origin: ORIGIN, cookie: alice.cookie } });
  const sent = nextMessage(wsAlice, 'presence.walk');
  const observed = nextMessage(wsBob, 'presence.walk');
  wsAlice.send(JSON.stringify({ type: 'walk', dx: 99, dz: 0 }));
  wsAlice.send(JSON.stringify({ type: 'walk', dx: 1, dz: 0 }));
  const move = await sent;
  assert.equal(move.userId, alice.user.id);
  assert.deepEqual(move.position, { x: -5.15, z: 8 });
  assert.deepEqual((await observed).position, move.position);
  const snapshot = (await t.call(bob, 'GET', '/api/classroom')).json();
  assert.deepEqual(snapshot.presence.find((entry) => entry.userId === alice.user.id).position, move.position);
  wsAlice.terminate();
  wsBob.terminate();
});

test('walking rejects invalid directions and collisions while allowing escape', async () => {
  const isolated = await setup();
  try {
    isolated.pod('obstacle');
    assert.equal(walkStep(isolated.db, { x: 22.3, z: 0 }, 1, 0), null);
    assert.equal(walkStep(isolated.db, { x: 3.9, z: 0 }, -1, 0), null);
    assert.ok(walkStep(isolated.db, { x: 3.2, z: 0 }, 1, 0));
    assert.equal(walkStep(isolated.db, { x: 0, z: -12.2 }, 0, 1), null);
    assert.equal(walkStep(isolated.db, { x: 0, z: 17.4 }, 0, 1), null);
    assert.ok(walkStep(isolated.db, { x: 9, z: 17.4 }, 0, 1));
    assert.ok(walkStep(isolated.db, { x: 9, z: 18.1 }, 0, -1));
    assert.equal(walkStep(isolated.db, { x: 9, z: 32.3 }, 0, 1), null);
    assert.equal(walkStep(isolated.db, { x: 5, z: 5 }, 0.1, 0), null);
    const angled = walkStep(isolated.db, { x: 5, z: 5 }, 0.6, -0.8);
    assert.ok(Math.abs(Math.hypot(angled.x - 5, angled.z - 5) - 0.45) < 0.01);
    assert.ok(angled.x > 5 && angled.z < 5);
    assert.equal(walkStep(isolated.db, { x: 5, z: 5 }, Number.NaN, 1), null);
    const slide = walkStep(isolated.db, { x: 4.2, z: 0.3 }, -1, 0);
    assert.ok(slide, 'glances along the table edge instead of stopping');
    assert.ok(Math.hypot(slide.x, slide.z) >= 3.85);
    assert.equal(walkStep(isolated.db, { x: -13, z: 28.7 }, 0, 1), null);
    assert.ok(walkStep(isolated.db, { x: -13, z: 30 }, 0, -1));
    assert.equal(walkStep(isolated.db, { x: 0, z: 22.4 }, 0, 1), null);
    const user = isolated.seedUser('outside-user', 'student');
    isolated.db.prepare("UPDATE users SET status = 'outside' WHERE id = ?").run(user.id);
    assert.equal(startingPosition(isolated.db, user.id, { position: { x: 1, z: 1 } }), null);
  } finally {
    await isolated.close();
  }
});

test('changing status clears an old walking position', async () => {
  const isolated = await setup();
  try {
    const user = isolated.seedUser('walker', 'student');
    const session = await isolated.as('walker');
    isolated.app.presence.set(user.id, { position: { x: 9, z: 24 } });
    assert.equal((await isolated.call(session, 'PUT', '/api/me/status', { status: 'break' })).statusCode, 200);
    const entry = isolated.app.presence.byUser.get(user.id);
    assert.ok(!entry?.position);
    assert.equal(startingPosition(isolated.db, user.id, entry).z, -12.6);
  } finally {
    await isolated.close();
  }
});

test('handshakes require proximity, honor opt-out, and are rate-limited', async () => {
  const isolated = await setup();
  try {
    const aliceId = isolated.seedUser('alice', 'student').id;
    const bobId = isolated.seedUser('bob', 'student').id;
    isolated.seedUser('observer', 'admin');
    const alice = await isolated.as('alice');
    const bob = await isolated.as('bob');
    const observer = await isolated.as('observer');
    const wsAlice = await isolated.app.injectWS('/ws', { headers: { origin: ORIGIN, cookie: alice.cookie } });
    const wsBob = await isolated.app.injectWS('/ws', { headers: { origin: ORIGIN, cookie: bob.cookie } });
    const wsObserver = await isolated.app.injectWS('/ws', { headers: { origin: ORIGIN, cookie: observer.cookie } });
    await isolated.call(bob, 'PUT', '/api/me/preferences', { handshakes: false });
    let response = nextMessage(wsAlice, 'handshake.rejected');
    wsAlice.send(JSON.stringify({ type: 'handshake', targetId: bobId }));
    assert.equal((await response).reason, 'disabled');
    await isolated.call(bob, 'PUT', '/api/me/preferences', { handshakes: true });
    isolated.app.presence.set(bobId, { position: { x: 10, z: 10 } });
    response = nextMessage(wsAlice, 'handshake.rejected');
    wsAlice.send(JSON.stringify({ type: 'handshake', targetId: bobId }));
    assert.equal((await response).reason, 'too_far');
    isolated.app.presence.set(bobId, { position: { x: -5, z: 8 } });
    const seen = nextMessage(wsObserver, 'handshake');
    wsAlice.send(JSON.stringify({ type: 'handshake', targetId: bobId }));
    assert.deepEqual(await seen, { type: 'handshake', userId: aliceId, targetId: bobId });
    response = nextMessage(wsAlice, 'handshake.rejected');
    wsAlice.send(JSON.stringify({ type: 'handshake', targetId: bobId }));
    assert.equal((await response).reason, 'slow_down');
    wsAlice.terminate();
    wsBob.terminate();
    wsObserver.terminate();
  } finally {
    await isolated.close();
  }
});

test('waves reach both people from a conversational distance and honor opt-out', async () => {
  const isolated = await setup();
  try {
    const aliceId = isolated.seedUser('alice', 'student').id;
    const bobId = isolated.seedUser('bob', 'student').id;
    const alice = await isolated.as('alice');
    const bob = await isolated.as('bob');
    const wsAlice = await isolated.app.injectWS('/ws', { headers: { origin: ORIGIN, cookie: alice.cookie } });
    const wsBob = await isolated.app.injectWS('/ws', { headers: { origin: ORIGIN, cookie: bob.cookie } });
    isolated.app.presence.set(aliceId, { position: { x: 0, z: 0 } });
    isolated.app.presence.set(bobId, { position: { x: 6, z: 0 } });
    const bobSees = nextMessage(wsBob, 'wave');
    const aliceSees = nextMessage(wsAlice, 'wave');
    wsAlice.send(JSON.stringify({ type: 'wave', targetId: bobId }));
    assert.deepEqual(await bobSees, { type: 'wave', userId: aliceId, targetId: bobId });
    assert.deepEqual(await aliceSees, { type: 'wave', userId: aliceId, targetId: bobId });
    let response = nextMessage(wsAlice, 'handshake.rejected');
    wsAlice.send(JSON.stringify({ type: 'wave', targetId: bobId }));
    assert.equal((await response).reason, 'slow_down');
    isolated.app.presence.lastWave.clear();
    isolated.app.presence.set(bobId, { position: { x: 15, z: 0 } });
    response = nextMessage(wsAlice, 'handshake.rejected');
    wsAlice.send(JSON.stringify({ type: 'wave', targetId: bobId }));
    assert.equal((await response).reason, 'too_far');
    await isolated.call(bob, 'PUT', '/api/me/preferences', { handshakes: false });
    response = nextMessage(wsAlice, 'handshake.rejected');
    wsAlice.send(JSON.stringify({ type: 'wave', targetId: bobId }));
    assert.equal((await response).reason, 'disabled');
    wsAlice.terminate();
    wsBob.terminate();
  } finally {
    await isolated.close();
  }
});

test('commons interactions move the person to the station and are visible to other users', async () => {
  const isolated = await setup();
  try {
    const aliceId = isolated.seedUser('alice', 'student').id;
    isolated.seedUser('bob', 'student');
    const alice = await isolated.as('alice');
    const bob = await isolated.as('bob');
    const wsAlice = await isolated.app.injectWS('/ws', { headers: { origin: ORIGIN, cookie: alice.cookie } });
    const wsBob = await isolated.app.injectWS('/ws', { headers: { origin: ORIGIN, cookie: bob.cookie } });
    let response = nextMessage(wsAlice, 'interaction.rejected');
    wsAlice.send(JSON.stringify({ type: 'interact', action: '__proto__' }));
    assert.equal((await response).reason, 'invalid_target');
    isolated.app.presence.set(aliceId, { position: { x: 5, z: 5 } });
    const seen = nextMessage(wsBob, 'presence.interaction');
    const moved = nextMessage(wsBob, 'presence.walk');
    wsAlice.send(JSON.stringify({ type: 'interact', action: 'coffee' }));
    assert.deepEqual(await moved, { type: 'presence.walk', userId: aliceId, position: { x: -13, z: 28.35 } });
    assert.deepEqual(await seen, { type: 'presence.interaction', userId: aliceId, action: 'coffee' });
    assert.deepEqual(isolated.app.presence.byUser.get(aliceId).position, { x: -13, z: 28.35 });
    response = nextMessage(wsAlice, 'interaction.rejected');
    wsAlice.send(JSON.stringify({ type: 'interact', action: 'coffee' }));
    assert.equal((await response).reason, 'slow_down');
    wsAlice.terminate();
    wsBob.terminate();
  } finally {
    await isolated.close();
  }
});

test('task realtime events are scoped and removed teams only receive invalidation', async () => {
  const isolated = await setup();
  try {
    const podA = isolated.pod('private-a');
    const podB = isolated.pod('private-b');
    const aliceId = isolated.seedUser('alice', 'student', { teamId: podA }).id;
    const bobId = isolated.seedUser('bob', 'student', { teamId: podB }).id;
    isolated.seedUser('teacher', 'instructor');
    const alice = await isolated.as('alice');
    const bob = await isolated.as('bob');
    const teacher = await isolated.as('teacher');
    const wsAlice = await isolated.app.injectWS('/ws', { headers: { origin: ORIGIN, cookie: alice.cookie } });
    const wsBob = await isolated.app.injectWS('/ws', { headers: { origin: ORIGIN, cookie: bob.cookie } });
    const bobEvents = [];
    wsBob.on('message', (raw) => bobEvents.push(JSON.parse(raw.toString()).type));
    const aliceEvent = nextMessage(wsAlice, 'tasks.changed');
    const created = (await isolated.call(teacher, 'POST', '/api/tasks', { title: 'Private work', podId: podA, assigneeId: aliceId })).json().task;
    assert.equal((await aliceEvent).task.id, created.id);
    const pong = nextMessage(wsBob, 'pong');
    wsBob.send(JSON.stringify({ type: 'ping' }));
    await pong;
    assert.equal(bobEvents.includes('tasks.changed'), false);
    const removed = nextMessage(wsAlice, 'tasks.changed');
    const assigned = nextMessage(wsBob, 'tasks.changed');
    assert.equal((await isolated.call(teacher, 'PATCH', `/api/tasks/${created.id}`, { podId: podB, assigneeId: bobId })).statusCode, 200);
    assert.equal('task' in await removed, false);
    assert.equal((await assigned).task.assigneeId, bobId);
    wsAlice.terminate();
    wsBob.terminate();
  } finally {
    await isolated.close();
  }
});

test('quiz events do not reveal drafts or other teams activity', async () => {
  const isolated = await setup();
  try {
    const podA = isolated.pod('quiz-a');
    const podB = isolated.pod('quiz-b');
    isolated.seedUser('alice', 'student', { teamId: podA });
    isolated.seedUser('bob', 'student', { teamId: podB });
    isolated.seedUser('teacher', 'instructor');
    const alice = await isolated.as('alice');
    const bob = await isolated.as('bob');
    const teacher = await isolated.as('teacher');
    const wsAlice = await isolated.app.injectWS('/ws', { headers: { origin: ORIGIN, cookie: alice.cookie } });
    const wsBob = await isolated.app.injectWS('/ws', { headers: { origin: ORIGIN, cookie: bob.cookie } });
    const aliceEvents = [];
    const bobEvents = [];
    wsAlice.on('message', (raw) => aliceEvents.push(JSON.parse(raw.toString()).type));
    wsBob.on('message', (raw) => bobEvents.push(JSON.parse(raw.toString()).type));
    const created = (await isolated.call(teacher, 'POST', '/api/quizzes', {
      title: 'Private quiz', podId: podA, questions: [{ prompt: 'Question?', choices: ['A', 'B'], correctOption: 0 }],
    })).json().quiz;
    const alicePong = nextMessage(wsAlice, 'pong');
    wsAlice.send(JSON.stringify({ type: 'ping' }));
    await alicePong;
    assert.equal(aliceEvents.includes('quizzes.changed'), false);
    const liveEvent = nextMessage(wsAlice, 'quizzes.changed');
    assert.equal((await isolated.call(teacher, 'POST', `/api/quizzes/${created.id}/publish`, {})).statusCode, 200);
    assert.equal((await liveEvent).quizId, created.id);
    const bobPong = nextMessage(wsBob, 'pong');
    wsBob.send(JSON.stringify({ type: 'ping' }));
    await bobPong;
    assert.equal(bobEvents.includes('quizzes.changed'), false);
    wsAlice.terminate();
    wsBob.terminate();
  } finally {
    await isolated.close();
  }
});
