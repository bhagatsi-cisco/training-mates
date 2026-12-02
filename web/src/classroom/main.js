import '../styles/base.css';
import './classroom.css';
import { api, loadMe, logout } from '../lib/api.js';
import { el, $, toast, initials, firstName } from '../lib/ui.js';
import { createEngine } from './scene/engine.js';
import { buildRoom } from './scene/room.js';
import { World } from './scene/world.js';
import { SHIRT, hex } from './scene/util.js';
import { ChatPanel } from './chat.js';
import { connectRealtime } from './realtime.js';
import { openAvatarEditor, openPasswordDialog } from './dialogs.js';

const VIEWS = {
  overview: { pos: [0, 24, 34], target: [0, 1.5, 0], rotate: true },
  instructor: { pos: [0.7, 5.6, -14.8], target: [0, 2, 6], rotate: false },
  front: { pos: [0, 4.4, 8.5], target: [0, 4.2, -15], rotate: false },
  top: { pos: [0, 52, 0.01], target: [0, 0, 0], rotate: true },
};

async function boot() {
  const me = await loadMe();
  if (!me || me.mustChangePassword) {
    location.replace('/');
    return;
  }
  const data = await api('/api/classroom');
  const state = {
    me,
    settings: data.settings,
    pods: data.pods,
    users: new Map(data.users.map((u) => [u.id, u])),
    seats: new Map(data.seats.map((s) => [s.userId, s])),
    online: new Set(data.online),
    rotate: true,
    names: true,
    activity: true,
    announcement: '',
  };

  const engine = createEngine($('#scene'));
  let world = null;
  const room = buildRoom(engine, () => world.getStats());
  world = new World(engine, room, { meId: me.id, onPick: handlePick });
  world.build(data);

  const chat = new ChatPanel({
    me,
    users: state.users,
    getMySeat: () => state.seats.get(me.id) || null,
    getPods: () => state.pods,
    isOnline: (id) => state.online.has(id),
    onUserClick: (id) => showProfile(id),
  });

  // ------------------------------------------------------------ top bar & menu
  const userBtn = $('#userBtn');
  const userMenu = $('#userMenu');
  function renderMe() {
    const u = state.users.get(me.id) || me;
    $('#userName').textContent = firstName(u.displayName);
    $('#userChip').textContent = initials(u.displayName);
    $('#userChip').style.setProperty('--c', hex(SHIRT[u.avatar.shirt] ?? SHIRT[0]));
  }
  renderMe();
  $('#mAdmin').hidden = me.role !== 'admin';
  const setMenu = (open) => {
    userMenu.hidden = !open;
    userBtn.setAttribute('aria-expanded', String(open));
  };
  userBtn.addEventListener('click', (e) => { e.stopPropagation(); setMenu(userMenu.hidden); });
  document.addEventListener('click', (e) => { if (!userMenu.contains(e.target)) setMenu(false); });
  $('#mLogout').addEventListener('click', () => logout());
  $('#mPassword').addEventListener('click', () => { setMenu(false); openPasswordDialog(); });
  $('#mAvatar').addEventListener('click', () => { setMenu(false); editAvatar(); });

  function editAvatar() {
    const u = state.users.get(me.id);
    if (!u || u.role === 'admin') return toast('Admins observe without an avatar.', 'info');
    openAvatarEditor({
      user: u,
      onPreview: (look) => world.avatars.get(me.id)?.setLook(look),
      onSaved: (updated) => {
        state.users.set(updated.id, updated);
        world.updateUser(updated);
        renderMe();
      },
    });
  }

  const tick = () => { $('#clock').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }); };
  tick();
  setInterval(tick, 1000);
  const renderOnline = () => { $('#onlineChip').textContent = `${state.online.size} online`; };
  renderOnline();

  // ------------------------------------------------------------ dock / views
  const rotateBtn = $('#rotateBtn');
  const namesBtn = $('#namesBtn');
  const activityBtn = $('#activityBtn');
  function setRotate(on) {
    state.rotate = on;
    engine.controls.autoRotate = on;
    rotateBtn.classList.toggle('on', on);
  }
  function setNames(on) {
    state.names = on;
    engine.labelRenderer.domElement.classList.toggle('names-off', !on);
    namesBtn.classList.toggle('on', on);
  }
  function setActivity(on) {
    state.activity = on;
    activityBtn.classList.toggle('on', on);
    $('#activity').hidden = !on || !state.settings.activityPanelEnabled;
  }
  function setView(name) {
    let view = VIEWS[name];
    if (name === 'me') {
      const v = world.avatarView(me.id);
      if (!v) return toast('You don\u2019t have a seat yet \u2014 click a glowing chair!', 'info');
      view = { ...v, rotate: false };
    }
    document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
    engine.flyTo(view.pos, view.target);
    setRotate(view.rotate);
  }
  rotateBtn.addEventListener('click', () => setRotate(!state.rotate));
  namesBtn.addEventListener('click', () => setNames(!state.names));
  activityBtn.addEventListener('click', () => setActivity(!state.activity));
  $('#speed').addEventListener('input', (e) => { engine.controls.autoRotateSpeed = Number(e.target.value); });
  document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
  $('#fsBtn').addEventListener('click', () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()));
  $('#announcementClose').addEventListener('click', () => { $('#announcement').hidden = true; });

  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, select, [contenteditable]') || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    const views = ['overview', 'me', 'instructor', 'front', 'top'];
    if (k >= '1' && k <= '5') setView(views[Number(k) - 1]);
    else if (k === 'r') setRotate(!state.rotate);
    else if (k === 'n') setNames(!state.names);
    else if (k === 'c') chat.toggle();
    else if (k === 'escape') hideProfile();
  });

  // ------------------------------------------------------------ activity feed
  function addActivity(text, color = '#22d3ee') {
    const list = $('#activityList');
    list.prepend(el('li', { style: { '--c': color } },
      el('span', { text }),
      el('time', { text: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })));
    while (list.children.length > 8) list.lastChild.remove();
  }
  const nameOf = (id) => state.users.get(id)?.displayName ?? 'Someone';
  const podOf = (id) => state.pods.find((p) => p.id === id);
  addActivity(`Welcome, ${firstName(me.displayName)}!`, '#34d399');

  // ------------------------------------------------------------ settings
  function applySettings(s, initial = false) {
    state.settings = s;
    $('#title').textContent = s.classroomTitle;
    $('#subtitle').textContent = s.subtitle;
    document.title = `${s.classroomTitle} \u00b7 Classroom`;
    room.setBanner(s.classroomTitle, s.subtitle);
    room.setScreensEnabled(s.bigScreensEnabled);
    world.setMarkersVisible(me.role === 'student' && s.seatChangeEnabled);
    activityBtn.hidden = !s.activityPanelEnabled;
    setActivity(state.activity);
    if (initial) {
      setRotate(s.autoRotateDefault);
      setNames(s.nameTagsDefault);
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
  }
  applySettings(data.settings, true);

  // ------------------------------------------------------------ picking / profile card
  const card = $('#profileCard');
  function hideProfile() { card.hidden = true; }

  function locationText(userId) {
    const u = state.users.get(userId);
    if (u?.role === 'instructor') return 'At the instructor desk';
    if (u?.role === 'admin') return 'Observing';
    const seat = state.seats.get(userId);
    const pod = seat && podOf(seat.podId);
    return pod ? `${pod.name} \u00b7 seat ${seat.seatIndex + 1}` : 'Standing in the lobby';
  }

  function showProfile(userId, x, y) {
    const u = state.users.get(userId);
    if (!u) return;
    const isMe = userId === me.id;
    const online = state.online.has(userId);
    const actions = [];
    if (!isMe && (state.settings.dmEnabled || me.role !== 'student') && (state.settings.chatEnabled || me.role !== 'student')) {
      actions.push(el('button', { class: 'btn primary small', type: 'button', text: 'Message', onclick: () => { hideProfile(); chat.openDm(userId); } }));
    }
    if (world.avatars.has(userId)) {
      actions.push(el('button', { class: 'btn small', type: 'button', text: 'Focus', onclick: () => {
        const v = world.avatarView(userId);
        if (v) { engine.flyTo(v.pos, v.target); setRotate(false); }
        hideProfile();
      } }));
    }
    if (isMe && u.role !== 'admin') actions.push(el('button', { class: 'btn small', type: 'button', text: 'Customise', onclick: () => { hideProfile(); editAvatar(); } }));
    card.replaceChildren(
      el('div', { class: 'row' },
        el('span', { class: 'avatar-chip big', style: { '--c': hex(SHIRT[u.avatar.shirt] ?? SHIRT[0]) }, text: initials(u.displayName) }),
        el('div', {},
          el('strong', { text: u.displayName + (isMe ? ' (you)' : '') }),
          u.title ? el('div', { class: 'title', text: u.title }) : null,
          el('small', { class: 'muted', text: `${u.role} \u00b7 ${online ? 'online' : 'offline'}` }))),
      el('p', { class: 'where', text: locationText(userId) }),
      el('div', { class: 'row' }, ...actions));
    card.hidden = false;
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    const px = x ?? window.innerWidth - w - 24;
    const py = y ?? 120;
    card.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, px + 12))}px`;
    card.style.top = `${Math.max(80, Math.min(window.innerHeight - h - 90, py - h / 2))}px`;
  }

  let moving = false;
  async function takeSeat(podId, seatIndex) {
    if (me.role !== 'student') return toast('Only students take seats.', 'info');
    if (moving) return;
    moving = true;
    const pod = podOf(podId);
    try {
      const { to } = await api('/api/seat', { method: 'POST', body: { podId, seatIndex } });
      toast(`Walking over to ${pod?.name ?? 'your new table'}\u2026`, 'success', 2500);
      onSeatMoved(me.id, to);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      moving = false;
    }
  }

  function handlePick(hit) {
    if (!hit) return hideProfile();
    if (hit.kind === 'seat') {
      hideProfile();
      return takeSeat(hit.podId, hit.seatIndex);
    }
    if (hit.kind === 'avatar') return showProfile(hit.userId, hit.clientX, hit.clientY);
    if (hit.kind === 'pod') {
      const v = world.podView(hit.podId);
      if (v) {
        engine.flyTo(v.pos, v.target);
        setRotate(true);
        document.querySelectorAll('[data-view]').forEach((b) => b.classList.remove('active'));
      }
    }
  }

  function onSeatMoved(userId, to) {
    const prev = state.seats.get(userId);
    if (to) state.seats.set(userId, { userId, ...to });
    else state.seats.delete(userId);
    if (prev?.podId === to?.podId && prev?.seatIndex === to?.seatIndex) return;
    if (to && !world.pods.has(to.podId)) return scheduleResync();
    world.applySeatMove(userId, to);
    if (userId === me.id) chat.onSeatChanged();
    const pod = to && podOf(to.podId);
    addActivity(pod ? `${firstName(nameOf(userId))} moved to ${pod.name}` : `${firstName(nameOf(userId))} left their seat`, pod?.color);
  }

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
    state.users.clear();
    fresh.users.forEach((u) => state.users.set(u.id, u));
    state.seats = new Map(fresh.seats.map((s) => [s.userId, s]));
    state.online = new Set(fresh.online);
    world.build(fresh);
    applySettings(fresh.settings);
    renderOnline();
    renderMe();
    chat.render();
  }

  let hellos = 0;
  connectRealtime({
    onEvent(ev) {
      switch (ev.type) {
        case 'hello':
          if (hellos++ > 0) scheduleResync();
          break;
        case 'presence':
          if (ev.online) state.online.add(ev.userId);
          else state.online.delete(ev.userId);
          world.setOnline(ev.userId, ev.online);
          renderOnline();
          if (ev.userId !== me.id && state.users.has(ev.userId)) {
            addActivity(`${firstName(nameOf(ev.userId))} ${ev.online ? 'joined' : 'left'}`, ev.online ? '#34d399' : '#64748b');
          }
          break;
        case 'seat.moved':
          onSeatMoved(ev.userId, ev.to);
          break;
        case 'chat.message':
          chat.onMessage(ev.message);
          world.messagesToday++;
          if (ev.message.channel !== 'dm') world.showBubble(ev.message.senderId, ev.message.body);
          break;
        case 'chat.deleted':
          chat.onDeleted(ev.id);
          break;
        case 'settings.updated':
          applySettings(ev.settings);
          break;
        case 'user.updated':
          state.users.set(ev.user.id, ev.user);
          world.updateUser(ev.user);
          if (ev.user.id === me.id) renderMe();
          break;
        case 'classroom.changed':
          scheduleResync();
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

  engine.start();
  requestAnimationFrame(() => $('#loader').classList.add('hide'));
}

boot().catch((err) => {
  if (err?.status === 401 || err?.status === 403) {
    location.replace('/');
    return;
  }
  const loader = $('#loader p');
  if (loader) loader.textContent = `Could not load the classroom: ${err?.message ?? 'unknown error'}`;
});
