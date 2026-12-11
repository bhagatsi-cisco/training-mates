import '../../shared/styles/base.css';
import '../../shared/styles/components.css';
import './classroom.css';
import * as THREE from 'three';
import { api, loadMe, logout } from '../../shared/api.js';
import { el, $, modal, toast, initials, firstName } from '../../shared/ui.js';
import { STATUSES, SPOTS, userColor } from '../../shared/constants.js';
import { connectRealtime } from '../../shared/realtime.js';
import { createEngine } from '../../scene/engine.js';
import { buildRoom } from '../../scene/room.js';
import { World } from '../../scene/world.js';
import { ChatPanel } from '../../features/chat/chat.js';
import { Boards } from '../../features/boards/boards.js';
import { OrgExplorer } from '../../features/org/org.js';
import { openProfile } from '../../features/profile-card/profile.js';
import { openStatusPicker } from '../../features/status/status.js';
import { openAvatarEditor } from '../../features/avatar-editor/editor.js';
import { openPasswordDialog } from '../../features/account/password.js';
import { runOnboarding } from '../../features/onboarding/onboarding.js';
import { openQuizzes } from '../../features/quizzes/quizzes.js';
import { createHelpGuide } from '../../features/help/guide.js';
import { openChess } from '../../features/games/chess.js';
import { openCollaboration } from '../../features/collaboration/polls-standups.js';
import { openLaptop } from '../../features/laptop/laptop.js';
import { cameraPose, cameraRelativeStep } from '../../scene/camera.js';

const VIEWS = {
  overview: { pos: [0, 28, 40], target: [0, 1.5, 0], rotate: true },
  instructor: { pos: [0.7, 5.6, -14.8], target: [0, 2, 6], rotate: false },
  front: { pos: [0, 4.4, 9.5], target: [0, 4.2, -15], rotate: false },
  top: { pos: [0, 60, 0.01], target: [0, 0, 0], rotate: true },
};

async function boot() {
  const me = await loadMe();
  if (!me || me.mustChangePassword) {
    location.replace('/');
    return;
  }
  const data = await api('/api/classroom');
  const state = {
    settings: data.settings,
    pods: data.pods,
    users: new Map(data.users.map((u) => [u.id, u])),
    online: new Set(data.online),
    rotate: false,
    cameraMode: 'orbit',
    names: true,
    activity: true,
    announcement: '',
  };
  const isStudent = me.role === 'student';
  const canTakeSeat = true;
  const meUser = () => state.users.get(me.id) ?? me;
  const nameOf = (id) => state.users.get(id)?.displayName ?? 'Someone';
  const podOf = (id) => state.pods.find((p) => p.id === id);

  // ------------------------------------------------------------ scene
  const engine = createEngine($('#scene'));
  let world = null;
  const room = buildRoom(engine, () => world.getStats());
  world = new World(engine, room, { meId: me.id, onPick: handlePick });
  world.build(data);
  const instructor = data.users.find((u) => u.role === 'instructor');
  room.setInstructorName(instructor?.displayName);

  let rt = null;
  let quizPanel = null;
  let gamePanel = null;
  let collaborationPanel = null;
  const send = (event) => rt?.send(event);
  createHelpGuide({ role: me.role, getSettings: () => state.settings });
  let nearbyUserId = null;
  const HANDSHAKE_RANGE = 3.5;
  const LOOK_RANGE = 10;
  const interactName = el('strong');
  const interactHint = el('small', { class: 'muted' });
  const handshakeBtn = el('button', { class: 'btn small', type: 'button', text: 'Handshake',
    onclick: () => { if (nearbyUserId !== null) send({ type: 'handshake', targetId: nearbyUserId }); } });
  const waveBtn = el('button', { class: 'btn small', type: 'button', text: 'Wave',
    onclick: () => { if (nearbyUserId !== null) send({ type: 'wave', targetId: nearbyUserId }); } });
  const interactPanel = el('div', { class: 'interact-panel glass', role: 'group', 'aria-label': 'Interact with a nearby person', hidden: true },
    el('div', { class: 'interact-head' }, interactName, interactHint),
    el('div', { class: 'row' }, handshakeBtn, waveBtn,
      el('button', { class: 'btn small', type: 'button', text: 'Message', onclick: () => { if (nearbyUserId !== null) chat.openDm(nearbyUserId); } }),
      el('button', { class: 'btn small', type: 'button', text: 'Profile', onclick: () => { if (nearbyUserId !== null) showProfile(nearbyUserId); } })));
  document.body.append(interactPanel);
  const greetingCard = el('div', { class: 'greeting-card glass', role: 'status', hidden: true });
  document.body.append(greetingCard);
  let greetingTimer = null;
  function showGreeting(fromId, kind) {
    const name = firstName(nameOf(fromId));
    const reply = el('button', { class: 'btn small primary', type: 'button', text: 'Wave back',
      onclick: () => { send({ type: 'wave', targetId: fromId }); greetingCard.hidden = true; } });
    greetingCard.replaceChildren(el('span', { text: kind === 'handshake' ? `${name} shook hands with you` : `${name} waved at you` }), reply,
      el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Dismiss', text: '\u2715', onclick: () => { greetingCard.hidden = true; } }));
    greetingCard.hidden = false;
    clearTimeout(greetingTimer);
    greetingTimer = setTimeout(() => { greetingCard.hidden = true; }, 7000);
  }
  const lookDirection = new THREE.Vector3();
  let nearbyElapsed = 0;
  // Offer interactions for whoever is closest, or whoever the camera is pointed at.
  engine.onFrame((dt) => {
    nearbyElapsed += dt;
    if (nearbyElapsed < 0.2) return;
    nearbyElapsed = 0;
    const self = world.avatars.get(me.id);
    let best = null;
    if (self?.root.visible && me.onboarded) {
      engine.camera.getWorldDirection(lookDirection);
      const viewYaw = Math.atan2(lookDirection.x, lookDirection.z);
      for (const [userId, avatar] of world.avatars) {
        if (userId === me.id || !state.online.has(userId) || !avatar.root.visible) continue;
        const dx = avatar.root.position.x - self.root.position.x;
        const dz = avatar.root.position.z - self.root.position.z;
        const distance = Math.hypot(dx, dz);
        if (distance > LOOK_RANGE) continue;
        const off = Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - viewYaw), Math.cos(Math.atan2(dx, dz) - viewYaw)));
        const near = distance <= HANDSHAKE_RANGE;
        if (!near && off > 0.35) continue;
        const score = near ? distance : HANDSHAKE_RANGE + off * 10 + distance * 0.2;
        if (!best || score < best.score) best = { userId, distance, score };
      }
    }
    nearbyUserId = best?.userId ?? null;
    world.setFocus(nearbyUserId);
    interactPanel.hidden = !best;
    if (!best) return;
    const close = best.distance <= HANDSHAKE_RANGE;
    interactName.textContent = nameOf(best.userId);
    interactHint.textContent = close ? 'Nearby' : `${best.distance.toFixed(1)} m away - walk closer to shake hands`;
    handshakeBtn.disabled = !close;
  });

  // ------------------------------------------------------------ features
  const chat = new ChatPanel({
    me,
    users: state.users,
    getMySeat: () => world.chairOfUser(me.id),
    getPods: () => state.pods,
    isOnline: (id) => state.online.has(id),
    onUserClick: (id) => showProfile(id),
    onTyping: (on) => send({ type: 'activity', activity: on ? 'typing' : null }),
  });

  const boards = new Boards({
    room, me,
    getUsers: () => state.users,
    getPods: () => state.pods,
    settings: () => state.settings,
    onSpot: (spot) => goToSpot(spot),
    onActivity: (activity) => send({ type: 'activity', activity }),
  });
  const needsOnboarding = !me.onboarded;
  if (!needsOnboarding) boards.loadAll();

  const org = new OrgExplorer({
    getUsers: () => state.users,
    getPods: () => state.pods,
    isOnline: (id) => state.online.has(id),
    onFocusPod: (podId) => flyToPod(podId),
    onUserClick: (id) => showProfile(id),
  });

  function showProfile(userId) {
    hideCard();
    openProfile(userId, {
      me, pods: state.pods,
      actions: {
        message: (id) => chat.openDm(id),
        focus: (id) => focusUser(id),
        kudos: (id) => boards.openKudosFor(id),
      },
    });
  }

  async function showPodSummary(podId) {
    const pod = podOf(podId);
    if (!pod) return;
    const content = el('div', { class: 'stack' }, el('p', { class: 'muted', text: 'Loading...' }));
    modal(pod.name, content);
    try {
      const summary = await api(`/api/pods/${podId}/summary`);
      const members = [...state.users.values()].filter((user) => user.teamId === podId);
      const rows = members.map((user) => {
        const status = STATUSES[user.status] ?? STATUSES.available;
        return el('li', { text: `${user.displayName}: ${state.online.has(user.id) ? (user.statusText || status.label) : 'Offline'}` });
      });
      const taskText = summary.tasks === null ? 'Task summary is available to this team.'
        : summary.tasks.length ? summary.tasks.map((task) => `${task.status.replace('_', ' ')}: ${task.count}`).join(' | ')
          : 'No tasks assigned to this team.';
      content.replaceChildren(el('p', { text: pod.topic }), el('ul', {}, ...rows), el('p', { text: taskText }));
    } catch (error) {
      content.replaceChildren(el('p', { class: 'error-text', text: error.message }));
    }
  }

  // ------------------------------------------------------------ profile icon & control panel
  const controlsToggle = $('#controlsToggle');
  const controlCenter = $('#topActions');
  function setControls(open) {
    controlsToggle.setAttribute('aria-expanded', String(open));
    controlCenter.hidden = !open;
  }
  setControls(false);
  controlsToggle.addEventListener('click', (event) => {
    event.stopPropagation();
    setControls(controlCenter.hidden);
  });
  document.addEventListener('pointerdown', (event) => {
    if (!controlCenter.hidden && !controlCenter.contains(event.target) && !controlsToggle.contains(event.target)) setControls(false);
  });
  function renderMe() {
    const u = meUser();
    $('#userName').textContent = u.displayName;
    for (const chip of [$('#userChip'), $('#fabChip')]) {
      chip.textContent = initials(u.displayName);
      chip.style.setProperty('--c', userColor(u));
    }
    const st = STATUSES[u.status] ?? STATUSES.available;
    $('#statusLabel').textContent = u.statusText || st.label;
    $('#statusDot').style.background = st.color;
    $('#fabDot').style.background = st.color;
    $('#statusBtn').hidden = false;
  }
  renderMe();
  $('#mAdmin').hidden = me.role !== 'admin';
  $('#mLogout').addEventListener('click', () => logout());
  $('#mPassword').addEventListener('click', () => { setControls(false); openPasswordDialog(); });
  $('#mAvatar').addEventListener('click', () => { setControls(false); editAvatar(); });
  $('#statusBtn').addEventListener('click', () => { setControls(false); editStatus(); });
  $('#orgBtn').addEventListener('click', () => { setControls(false); org.toggle(); });
  const hint = $('#hint');
  setTimeout(() => hint.classList.add('fade'), 9000);

  function onSelfUpdated(user) {
    state.users.set(user.id, user);
    world.updateUser(user);
    renderMe();
  }

  function editAvatar() {
    openAvatarEditor({
      user: meUser(),
      onPreview: (look) => world.avatars.get(me.id)?.setLook(look),
      onSaved: onSelfUpdated,
    });
  }

  function editStatus() {
    openStatusPicker({
      user: meUser(),
      onSaved: (u) => {
        onSelfUpdated(u);
        if (u.status === 'outside') toast('See you later! Walking out of the gate\u2026', 'info');
      },
    });
  }

  const tick = () => { $('#clock').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };
  tick();
  setInterval(tick, 10_000);
  const renderOnline = () => { $('#onlineChip').textContent = `${state.online.size} online`; };
  renderOnline();

  // ------------------------------------------------------------ camera & dock
  const rotateBtn = $('#rotateBtn');
  const namesBtn = $('#namesBtn');
  const activityBtn = me.role === 'admin' ? el('button', { id: 'activityBtn', class: 'cc-item toggle on', type: 'button', text: 'Activity feed' }) : null;
  if (activityBtn) {
    $('#fsBtn').before(activityBtn);
    document.body.append(el('aside', { id: 'activity', class: 'activity glass', 'aria-label': 'Live activity' },
      el('h2', {}, el('span', { class: 'pulse' }), 'Live activity'), el('ul', { id: 'activityList' })));
  }
  function setRotate(on) {
    state.rotate = on;
    engine.controls.autoRotate = on && state.cameraMode === 'orbit';
    rotateBtn.classList.toggle('on', on && state.cameraMode === 'orbit');
  }
  let preferenceSave = Promise.resolve();
  function savePreference(patch) {
    preferenceSave = preferenceSave.then(() => api('/api/me/preferences', { method: 'PUT', body: patch }))
      .catch(() => toast('Could not save your display preference.', 'error'));
  }
  function toggleRotate() {
    setRotate(!state.rotate);
    savePreference({ autoRotate: state.rotate });
  }
  function setNames(on) {
    state.names = on;
    engine.labelRenderer.domElement.classList.toggle('names-off', !on);
    namesBtn.classList.toggle('on', on);
  }
  function toggleNames() {
    setNames(!state.names);
    savePreference({ nameTags: state.names });
  }
  function setActivityPanel(on) {
    state.activity = on;
    if (!activityBtn) return;
    activityBtn.classList.toggle('on', on);
    $('#activity').hidden = !on || !state.settings.activityPanelEnabled;
  }
  const markView = (name) => document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  const followAnchor = new THREE.Vector3();
  const cameraAnchor = new THREE.Vector3();
  const followDelta = new THREE.Vector3();
  let hasFollowAnchor = false;
  const setOwnHeadVisible = (visible) => {
    const avatar = world.avatars.get(me.id);
    if (avatar?.head) avatar.head.visible = visible;
  };
  function setCameraMode(mode, { move = true, persist = true } = {}) {
    if (!['orbit', 'tpp', 'fpp'].includes(mode)) return;
    const avatar = world.avatars.get(me.id);
    if (mode !== 'orbit' && !avatar) return toast('Your character is not ready yet.', 'info');
    state.cameraMode = mode;
    document.querySelectorAll('[data-camera]').forEach((button) => {
      const selected = button.dataset.camera === mode;
      button.setAttribute('aria-pressed', String(selected));
      button.classList.toggle('active', selected);
    });
    const controls = engine.controls;
    engine.cancelFly();
    setOwnHeadVisible(mode !== 'fpp');
    if (mode === 'orbit') {
      controls.enablePan = true;
      controls.minDistance = 3;
      controls.maxDistance = 70;
      controls.maxPolarAngle = Math.PI / 2.05;
      controls.autoRotate = state.rotate;
      rotateBtn.classList.toggle('on', state.rotate);
      hasFollowAnchor = false;
      if (move) engine.flyTo(VIEWS.overview.pos, VIEWS.overview.target);
    } else {
      controls.enablePan = false;
      controls.autoRotate = false;
      controls.minDistance = mode === 'fpp' ? 0.05 : 2;
      controls.maxDistance = mode === 'fpp' ? 0.2 : 6;
      controls.maxPolarAngle = mode === 'fpp' ? Math.PI * 0.85 : Math.PI / 2.05;
      const head = avatar.headPosition();
      const pose = cameraPose(head, avatar.root.rotation.y, mode);
      engine.camera.position.fromArray(pose.position);
      controls.target.fromArray(pose.target);
      controls.update();
      followAnchor.copy(head);
      hasFollowAnchor = true;
      rotateBtn.classList.remove('on');
    }
    if (persist) savePreference({ cameraMode: mode });
  }
  // Follow cameras track the head's position; the view direction stays under mouse/trackpad control.
  engine.onFrame(() => {
    if (state.cameraMode === 'orbit') return;
    const avatar = world.avatars.get(me.id);
    if (!avatar) return;
    if (state.cameraMode === 'fpp' && avatar.head.visible) avatar.head.visible = false;
    avatar.headPosition(cameraAnchor);
    if (!hasFollowAnchor) {
      followAnchor.copy(cameraAnchor);
      hasFollowAnchor = true;
      return;
    }
    followDelta.subVectors(cameraAnchor, followAnchor);
    engine.camera.position.add(followDelta);
    engine.controls.target.add(followDelta);
    followAnchor.copy(cameraAnchor);
  });
  function fly(view) {
    if (state.cameraMode !== 'orbit') setCameraMode('orbit', { move: false });
    engine.flyTo(view.pos, view.target);
  }
  function setView(name) {
    if (name === 'me') {
      const v = world.avatarView(me.id);
      if (!v) return toast(isStudent ? 'Pick a chair first \u2014 click a glowing one!' : 'You are observing.', 'info');
      fly(v);
    } else fly(VIEWS[name]);
    markView(name);
  }
  function flyToPod(podId) {
    if (state.cameraMode !== 'orbit') setCameraMode('orbit', { move: false });
    const v = world.podView(podId);
    if (v) fly(v);
    markView(null);
  }
  function focusUser(userId) {
    const v = world.avatarView(userId);
    if (!v) return toast(`${firstName(nameOf(userId))} is not in the room right now.`, 'info');
    fly(v);
    markView(null);
  }
  rotateBtn.addEventListener('click', toggleRotate);
  document.querySelectorAll('[data-camera]').forEach((button) => button.addEventListener('click', () => setCameraMode(button.dataset.camera)));
  namesBtn.addEventListener('click', toggleNames);
  activityBtn?.addEventListener('click', () => setActivityPanel(!state.activity));
  let speedTimer = null;
  $('#speed').addEventListener('input', (e) => {
    const speed = Number(e.target.value);
    engine.controls.autoRotateSpeed = speed;
    clearTimeout(speedTimer);
    speedTimer = setTimeout(() => savePreference({ rotationSpeed: speed }), 350);
  });
  document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
  document.querySelectorAll('[data-board]').forEach((b) => b.addEventListener('click', () => openBoard(b.dataset.board)));
  $('#screenSpot').addEventListener('change', (event) => {
    if (event.target.value) goToSpot(event.target.value);
    event.target.value = '';
  });
  function renderPodOptions() {
    $('#podSummary').replaceChildren(el('option', { value: '', text: 'Teams' }),
      ...state.pods.map((pod) => el('option', { value: pod.id, text: pod.name })));
  }
  renderPodOptions();
  $('#podSummary').addEventListener('change', (event) => {
    if (event.target.value) showPodSummary(Number(event.target.value));
    event.target.value = '';
  });
  $('#amenitySelect').addEventListener('change', (event) => {
    if (event.target.value) send({ type: 'interact', action: event.target.value });
    event.target.value = '';
  });
  $('#quizzesBtn').addEventListener('click', () => { quizPanel = openQuizzes({ me: meUser(), pods: state.pods }); });
  function openGames() { gamePanel = openChess({ me: meUser(), onClose: () => { gamePanel = null; } }); }
  $('#gamesBtn').addEventListener('click', openGames);
  function openTeamTools() {
    collaborationPanel = openCollaboration({ me: meUser(), pods: state.pods, onClose: () => { collaborationPanel = null; } });
  }
  $('#collaborationBtn').addEventListener('click', openTeamTools);
  const laptopBadge = el('span', { class: 'rail-badge', hidden: true });
  $('#laptopBtn').append(laptopBadge);
  function openMyLaptop() {
    openLaptop({
      me: meUser(),
      onScreen: (lines) => world.setLaptopScreen(me.id, lines),
      onCommand: (name) => { if (name === 'standup') openTeamTools(); },
      onSelfUpdated,
      onFocusTick: (ms) => {
        laptopBadge.hidden = !ms;
        laptopBadge.textContent = `${Math.ceil(ms / 60_000)}m`;
      },
    });
  }
  $('#laptopBtn').addEventListener('click', openMyLaptop);
  $('#returnSeatBtn').addEventListener('click', () => goToSpot(null));
  $('#commonsBtn').addEventListener('click', () => goToSpot('commons'));
  $('#fsBtn').addEventListener('click', () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()));
  $('#announcementClose').addEventListener('click', () => { $('#announcement').hidden = true; });

  function openBoard(board) {
    const v = world.boardView(board);
    fly(v);
    markView(null);
    boards.open(board);
  }

  const walkKeys = new Set();
  const directions = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  const viewDirection = new THREE.Vector3();
  const WALK_INTERVAL = 0.18;
  let walkElapsed = 0;
  let lastBlockedHint = 0;
  function sendWalk() {
    walkElapsed = 0;
    engine.camera.getWorldDirection(viewDirection);
    const { dx, dz } = cameraRelativeStep(walkKeys, viewDirection);
    if (dx || dz) send({ type: 'walk', dx, dz });
  }
  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.querySelector('.modal-backdrop')) return;
    if (directions[e.key]) {
      e.preventDefault();
      const wasEmpty = walkKeys.size === 0;
      walkKeys.add(directions[e.key]);
      if (wasEmpty) sendWalk();
      return;
    }
    const k = e.key.toLowerCase();
    const views = ['overview', 'me', 'instructor', 'front', 'top'];
    if (k >= '1' && k <= '5') setView(views[Number(k) - 1]);
    else if (k === 'r') toggleRotate();
    else if (k === 'n') toggleNames();
    else if (k === 'c') chat.toggle();
    else if (k === 'o') org.toggle();
    else if (k === 's') editStatus();
    else if (k === 'escape') hideCard();
  });
  document.addEventListener('keyup', (e) => { if (directions[e.key]) walkKeys.delete(directions[e.key]); });
  window.addEventListener('blur', () => walkKeys.clear());
  document.querySelectorAll('[data-walk]').forEach((button) => {
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      const wasEmpty = walkKeys.size === 0;
      walkKeys.add(button.dataset.walk);
      if (wasEmpty) sendWalk();
    });
    const release = () => walkKeys.delete(button.dataset.walk);
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('lostpointercapture', release);
    button.addEventListener('click', (event) => {
      if (event.detail === 0) { walkKeys.add(button.dataset.walk); sendWalk(); release(); }
    });
  });
  engine.onFrame((dt) => {
    if (!walkKeys.size) return;
    walkElapsed += dt;
    if (walkElapsed < WALK_INTERVAL) return;
    if (document.querySelector('.modal-backdrop')) {
      walkKeys.clear();
      return;
    }
    sendWalk();
  });

  // ------------------------------------------------------------ spots (walk to boards / lounge)
  function goToSpot(spot) {
    send({ type: 'spot', spot });
    world.setSpot(me.id, spot);
    if (spot) toast(`Walking to the ${SPOTS[spot].toLowerCase()}\u2026`, 'info', 2000);
  }

  // ------------------------------------------------------------ activity feed
  function addActivity(text, color = '#22d3ee') {
    const list = $('#activityList');
    if (!list) return;
    list.prepend(el('li', { style: { '--c': color } },
      el('span', { text }),
      el('time', { text: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })));
    while (list.children.length > 8) list.lastChild.remove();
  }
  addActivity(`Welcome, ${firstName(me.displayName)}!`, '#34d399');

  // ------------------------------------------------------------ settings
  function applySettings(s, initial = false) {
    state.settings = s;
    $('#title').textContent = s.classroomTitle;
    $('#subtitle').textContent = s.subtitle;
    document.title = `${s.classroomTitle} \u00b7 Classroom`;
    room.setBanner(s.classroomTitle, s.subtitle);
    room.setScreensEnabled(s.bigScreensEnabled);
    if (activityBtn) activityBtn.hidden = !s.activityPanelEnabled;
    $('#quizzesBtn').hidden = !s.quizzesEnabled;
    setActivityPanel(state.activity);
    if (initial) {
      setRotate(me.preferences?.autoRotate === true);
      setNames(me.preferences?.nameTags ?? s.nameTagsDefault);
      setCameraMode(me.preferences?.cameraMode ?? 'orbit', { move: false, persist: false });
      engine.controls.autoRotateSpeed = me.preferences?.rotationSpeed ?? 0.8;
      $('#speed').value = String(engine.controls.autoRotateSpeed);
    }
    if (s.announcement !== state.announcement) {
      state.announcement = s.announcement;
      $('#announcementText').textContent = s.announcement;
      $('#announcement').hidden = !s.announcement;
      if (s.announcement && !initial) {
        toast(`Announcement: ${s.announcement}`, 'info', 6000);
        addActivity(`Announcement: ${s.announcement}`, '#f472b6');
      }
    }
    chat.applySettings(s);
    refreshMarkers();
  }

  function refreshMarkers() {
    const s = state.settings;
    const seated = Boolean(world.chairOfUser(me.id));
    world.setMarkers({
      seats: canTakeSeat && s.seatChangeEnabled,
      slots: canTakeSeat && seated && s.seatChangeEnabled && s.chairCarryEnabled,
    });
    $('#seatPrompt').hidden = !canTakeSeat || seated || me.role === 'instructor' || !me.onboarded;
  }
  applySettings(data.settings, true);

  // ------------------------------------------------------------ picking
  const card = $('#profileCard');
  function hideCard() { card.hidden = true; }

  function locationText(userId) {
    const av = world.avatars.get(userId);
    const loc = av?.location;
    if (!loc) return 'Observing';
    if (loc.kind === 'chair') {
      const c = world.chairs.get(loc.chairId);
      return `At ${podOf(c?.podId)?.name ?? 'a table'}`;
    }
    if (loc.kind === 'spot') return `At the ${SPOTS[loc.spot].toLowerCase()}`;
    if (loc.kind === 'lounge') return 'Chilling in the lounge';
    if (loc.kind === 'outside') return 'Out of the office';
    if (loc.kind === 'instructor') return 'At the instructor desk';
    return 'Looking for a seat';
  }

  function showCard(userId, x, y) {
    const u = state.users.get(userId);
    if (!u) return;
    const isMe = userId === me.id;
    const st = STATUSES[u.status] ?? STATUSES.available;
    const team = podOf(u.teamId);
    card.replaceChildren(
      el('div', { class: 'row' },
        el('span', { class: 'avatar-chip big', style: { '--c': userColor(u) }, text: initials(u.displayName) }),
        el('div', {},
          el('strong', { text: u.displayName + (isMe ? ' (you)' : '') }),
          u.title ? el('div', { class: 'title', text: u.title }) : null,
          el('small', { class: 'muted', text: `${u.role}${team ? ` \u00b7 ${team.name}` : ''} \u00b7 ${state.online.has(userId) ? 'online' : 'offline'}` }))),
      el('div', { class: 'status-line', style: { '--c': st.color } }, el('span', { class: 'dot', style: { background: st.color } }), el('span', { text: u.statusText || st.label })),
      el('p', { class: 'where', text: locationText(userId) }),
      el('div', { class: 'row' },
        el('button', { class: 'btn small primary', type: 'button', text: 'Profile', onclick: () => showProfile(userId) }),
        !isMe ? el('button', { class: 'btn small', type: 'button', text: 'Message', onclick: () => { hideCard(); chat.openDm(userId); } }) : null,
        !isMe && state.settings.kudosEnabled ? el('button', { class: 'btn small', type: 'button', text: 'Kudos', onclick: () => { hideCard(); boards.openKudosFor(userId); } }) : null,
        isMe ? el('button', { class: 'btn small', type: 'button', text: 'Status', onclick: () => { hideCard(); editStatus(); } }) : null));
    card.hidden = false;
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    card.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, (x ?? window.innerWidth - w - 24) + 12))}px`;
    card.style.top = `${Math.max(80, Math.min(window.innerHeight - h - 90, (y ?? 120) - h / 2))}px`;
  }

  let moving = false;
  async function takeSeat(podId, slot, carry) {
    if (moving) return;
    moving = true;
    try {
      const move = await api('/api/seat', { method: 'POST', body: { podId, slot, carry } });
      if (world.spots.get(me.id)) goToSpot(null);
      toast(carry ? `Carrying your chair to ${podOf(podId)?.name}\u2026` : `Walking over to ${podOf(podId)?.name}\u2026`, 'success', 2500);
      onSeatMoved(me.id, move);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      moving = false;
    }
  }

  function handlePick(hit) {
    if (!hit) return hideCard();
    hideCard();
    if (hit.kind === 'seat') return takeSeat(hit.podId, hit.slot, false);
    if (hit.kind === 'slot') return takeSeat(hit.podId, hit.slot, true);
    if (hit.kind === 'avatar') return showCard(hit.userId, hit.clientX, hit.clientY);
    if (hit.kind === 'board') return openBoard(hit.board);
    if (hit.kind === 'screen') return goToSpot(hit.spot);
    if (hit.kind === 'pod-globe') return showPodSummary(hit.podId);
    if (hit.kind === 'games') return openGames();
    if (hit.kind === 'amenity') return send({ type: 'interact', action: hit.action });
    if (hit.kind === 'pod') return flyToPod(hit.podId);
    if (hit.kind === 'laptop') {
      const owner = world.chairs.get(hit.chairId)?.occupant;
      if (owner === me.id) return openMyLaptop();
      return toast(`That is ${firstName(nameOf(owner))}'s laptop.`, 'info', 2200);
    }
  }

  const seen = new Set();
  function onSeatMoved(userId, move) {
    const key = `${userId}:${move.to?.chairId ?? 'x'}:${move.to?.podId}:${move.to?.slot}:${move.carried}`;
    if (seen.has(key)) return;
    seen.add(key);
    setTimeout(() => seen.delete(key), 5000);
    world.applySeatMove(userId, move);
    if (userId === me.id) {
      chat.onSeatChanged();
      refreshMarkers();
    } else refreshMarkers();
    const pod = move.to && podOf(move.to.podId);
    const who = firstName(nameOf(userId));
    addActivity(pod ? `${who} ${move.carried ? 'carried their chair to' : 'sat down at'} ${pod.name}` : `${who} left their seat`, pod?.color);
    org.rerenderIfOpen();
  }

  // ------------------------------------------------------------ gaze sharing
  const lastLook = new THREE.Vector3(1e6, 0, 0);
  const cameraDirection = new THREE.Vector3();
  const lookPoint = new THREE.Vector3();
  let lookAcc = 0;
  engine.onFrame((dt) => {
    lookAcc += dt;
    const avatar = world.avatars.get(me.id);
    if (!avatar) return;
    engine.camera.getWorldDirection(cameraDirection);
    lookPoint.copy(avatar.root.position).addScaledVector(cameraDirection, 4);
    lookPoint.x = THREE.MathUtils.clamp(lookPoint.x, -25, 25);
    lookPoint.y = THREE.MathUtils.clamp(2.4 + cameraDirection.y * 4, -1, 15);
    lookPoint.z = THREE.MathUtils.clamp(lookPoint.z, -40, 40);
    world.setLook(me.id, lookPoint);
    if (lookAcc < 0.4 || lookPoint.distanceTo(lastLook) < 0.4) return;
    lookAcc = 0;
    lastLook.copy(lookPoint);
    send({ type: 'look', x: lookPoint.x, y: lookPoint.y, z: lookPoint.z });
  });

  // ------------------------------------------------------------ realtime
  let resyncTimer = null;
  function scheduleResync() {
    clearTimeout(resyncTimer);
    resyncTimer = setTimeout(resync, 300);
  }
  async function resync() {
    let fresh;
    try {
      fresh = await api('/api/classroom');
    } catch (err) {
      if (err.status === 401 || err.status === 403) location.replace('/');
      return;
    }
    state.pods = fresh.pods;
    renderPodOptions();
    state.users.clear();
    fresh.users.forEach((u) => state.users.set(u.id, u));
    state.online = new Set(fresh.online);
    world.build(fresh);
    applySettings(fresh.settings);
    renderOnline();
    renderMe();
    chat.render();
    boards.repaintAll();
    org.rerenderIfOpen();
    gamePanel?.refresh();
  }

  let hellos = 0;
  function startRealtime() {
    rt = connectRealtime({
    onEvent(ev) {
      switch (ev.type) {
        case 'hello':
          if (hellos++ > 0) scheduleResync();
          break;
        case 'presence':
          if (ev.online) state.online.add(ev.userId);
          else {
            state.online.delete(ev.userId);
            world.setActivity(ev.userId, null);
            if (world.spots.has(ev.userId)) world.setSpot(ev.userId, null);
          }
          world.setOnline(ev.userId, ev.online);
          renderOnline();
          if (ev.userId !== me.id && state.users.has(ev.userId)) addActivity(`${firstName(nameOf(ev.userId))} ${ev.online ? 'joined' : 'left'}`, ev.online ? '#34d399' : '#64748b');
          org.rerenderIfOpen();
          break;
        case 'seat.moved':
          onSeatMoved(ev.userId, ev);
          break;
        case 'chat.message': {
          chat.onMessage(ev.message);
          if (me.role === 'admin') world.messagesToday++;
          const sender = state.users.get(ev.message.senderId);
          if (ev.message.channel === 'announcements' && sender && sender.role !== 'student') {
            world.showBubble(sender.id, ev.message.body, 'announce');
            if (sender.id !== me.id) toast(`${sender.displayName}: ${ev.message.body.slice(0, 120)}`, 'info', 6000);
          } else if (ev.message.channel !== 'dm') world.showBubble(ev.message.senderId, ev.message.body);
          break;
        }
        case 'chat.deleted':
          chat.onDeleted(ev.id);
          break;
        case 'settings.updated':
          applySettings(ev.settings);
          break;
        case 'user.updated': {
          const prev = state.users.get(ev.user.id);
          state.users.set(ev.user.id, ev.user);
          world.updateUser(ev.user);
          if (ev.user.id === me.id) renderMe();
          if (prev && prev.status !== ev.user.status && ev.user.id !== me.id) {
            addActivity(`${firstName(ev.user.displayName)} is ${(STATUSES[ev.user.status] ?? STATUSES.available).label.toLowerCase()}`, (STATUSES[ev.user.status] ?? STATUSES.available).color);
          }
          org.rerenderIfOpen();
          break;
        }
        case 'classroom.changed':
          scheduleResync();
          break;
        case 'look':
          world.setLook(ev.userId, new THREE.Vector3(ev.x, ev.y, ev.z));
          break;
        case 'presence.spot':
          world.setSpot(ev.userId, ev.spot);
          break;
        case 'presence.walk':
          world.setFreePosition(ev.userId, ev.position);
          break;
        case 'walk.blocked':
          if (Date.now() - lastBlockedHint > 3000) {
            lastBlockedHint = Date.now();
            toast('Something is in the way. Turn with the mouse or use another arrow.', 'info', 2200);
          }
          break;
        case 'handshake':
          world.playHandshake(ev.userId, ev.targetId);
          if (ev.targetId === me.id) showGreeting(ev.userId, 'handshake');
          break;
        case 'wave':
          world.playWave(ev.userId, ev.targetId);
          if (ev.targetId === me.id) showGreeting(ev.userId, 'wave');
          break;
        case 'handshake.rejected': {
          const reasons = { disabled: 'This person has turned off greetings.', too_far: 'Move closer first.', offline: 'This person is offline.', slow_down: 'Please wait a moment before greeting again.' };
          toast(reasons[ev.reason] ?? 'Greeting unavailable.', 'info');
          break;
        }
        case 'presence.interaction':
          world.playInteraction(ev.userId, ev.action);
          break;
        case 'interaction.rejected': {
          const reasons = { too_far: 'Move closer to use this station.', busy: 'This chair is in use.', slow_down: 'Please wait before using another station.' };
          toast(reasons[ev.reason] ?? 'This station is unavailable.', 'info');
          break;
        }
        case 'presence.activity':
          world.setActivity(ev.userId, ev.activity);
          break;
        case 'notices.changed':
          boards.reload('notice');
          addActivity('Notice board updated', '#fbbf24');
          break;
        case 'tasks.changed':
          boards.reload('tasks');
          if (org.isOpen) org.refresh();
          if (ev.task?.assigneeId === me.id && ev.task.status === 'todo' && ev.task.createdAt === ev.task.updatedAt) {
            toast(`New task for you: ${ev.task.title}`, 'info', 6000);
          }
          break;
        case 'kudos.created':
          boards.reload('fun');
          world.showBubble(ev.kudos.fromId, `Kudos to ${firstName(nameOf(ev.kudos.toId))}: ${ev.kudos.message}`, 'kudos');
          if (ev.kudos.toId === me.id) toast(`${nameOf(ev.kudos.fromId)} sent you kudos: ${ev.kudos.message}`, 'success', 6000);
          addActivity(`${firstName(nameOf(ev.kudos.fromId))} gave kudos to ${firstName(nameOf(ev.kudos.toId))}`, '#f472b6');
          break;
        case 'quizzes.changed':
          quizPanel?.refresh();
          break;
        case 'games.changed':
          gamePanel?.refresh();
          break;
        case 'polls.changed':
        case 'standups.changed':
          collaborationPanel?.refresh();
          break;
        default:
          break;
      }
    },
    onStatus(s) {
      $('#connChip').hidden = s === 'online';
    },
    async onAuthLost() {
      const u = await loadMe().catch(() => null);
      if (!u || u.mustChangePassword) location.replace('/');
    },
    });
  }
  if (me.onboarded) startRealtime();

  engine.start();
  requestAnimationFrame(() => $('#loader').classList.add('hide'));

  // ------------------------------------------------------------ first visit
  if (!me.onboarded) {
    runOnboarding({
      me: meUser(),
      hasChair: Boolean(world.chairOfUser(me.id)),
      isInstructor: me.role === 'instructor',
      onSaved: (u) => {
        me.onboarded = true;
        onSelfUpdated(u);
        boards.loadAll();
        startRealtime();
      },
      onPickSeat: () => {
        refreshMarkers();
        if (me.role === 'instructor') {
          fly(VIEWS.instructor, false);
        } else {
          const ownView = world.avatarView(me.id);
          if (ownView) fly(ownView, false);
          else fly(VIEWS.overview, false);
        }
      },
    });
  } else refreshMarkers();
}

boot().catch((err) => {
  if (err?.status === 401 || err?.status === 403) {
    location.replace('/');
    return;
  }
  const loader = $('#loader p');
  if (loader) loader.textContent = `Could not load the classroom: ${err?.message ?? 'unknown error'}`;
});
