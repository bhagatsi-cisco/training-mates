import '../styles/base.css';
import './admin.css';
import { api, loadMe, logout } from '../lib/api.js';
import { el, $, toast, modal, timeLabel } from '../lib/ui.js';

const content = $('#content');
let me = null;
let current = 'overview';

const SECTIONS = { overview, people, seating, tables, features, moderation, audit };

function head(title, subtitle, ...actions) {
  return el('div', { class: 'page-head' },
    el('div', {}, el('h1', { text: title }), el('p', { text: subtitle })),
    el('div', { class: 'toolbar' }, ...actions));
}

async function go(section) {
  current = section;
  document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('active', b.dataset.section === section));
  content.replaceChildren(el('p', { class: 'muted', text: 'Loading…' }));
  try {
    const nodes = await SECTIONS[section]();
    if (current === section) content.replaceChildren(...[nodes].flat());
  } catch (err) {
    if (err.status === 401 || err.status === 403) return location.replace('/');
    content.replaceChildren(el('p', { class: 'error-text', text: err.message }));
  }
}

function refreshButton() {
  return el('button', { class: 'btn small', type: 'button', text: 'Refresh', onclick: () => go(current) });
}

function showSecret(title, username, password) {
  const copy = el('button', { class: 'btn primary', type: 'button', text: 'Copy password', onclick: async () => {
    try {
      await navigator.clipboard.writeText(password);
      toast('Copied to clipboard', 'success');
    } catch {
      toast('Copy failed — select and copy manually.', 'error');
    }
  } });
  modal(title, el('div', { class: 'stack' },
    el('p', { text: `One-time password for ${username}. It is shown only once — share it privately. They must change it on first sign-in.` }),
    el('div', { class: 'secret', text: password }),
    copy));
}

// ------------------------------------------------------------ overview
async function overview() {
  const o = await api('/api/admin/overview');
  const card = (label, value) => el('div', { class: 'card' }, el('small', { text: label }), el('strong', { text: String(value) }));
  return [
    head('Overview', 'Live health of your classroom.', refreshButton()),
    el('div', { class: 'cards' },
      card('Online now', o.online),
      card('Active people', `${o.activeUsers}/${o.users}`),
      card('Seated', `${o.seated}/${o.seats}`),
      card('Messages today', o.messagesToday),
      card('Pending first login', o.pendingPasswordChange)),
    el('div', { class: 'panel' },
      el('h2', { text: 'Quick actions' }),
      el('div', { class: 'row' },
        el('button', { class: 'btn', type: 'button', text: 'Add a person', onclick: () => go('people').then(() => openCreateUser()) }),
        el('button', { class: 'btn', type: 'button', text: 'Post announcement', onclick: () => go('features') }),
        el('button', { class: 'btn', type: 'button', text: 'Arrange seating', onclick: () => go('seating') }),
        el('a', { class: 'btn', href: '/classroom', text: 'Enter classroom' }))),
  ];
}

// ------------------------------------------------------------ people
let peopleFilter = { q: '', role: '' };

async function people() {
  const [{ users }, { pods }] = await Promise.all([api('/api/admin/users'), api('/api/admin/pods')]);
  const podName = new Map(pods.map((p) => [p.id, p.name]));
  const tbody = el('tbody');

  const render = () => {
    const q = peopleFilter.q.toLowerCase();
    const rows = users.filter((u) => (!peopleFilter.role || u.role === peopleFilter.role)
      && (!q || u.displayName.toLowerCase().includes(q) || u.username.includes(q)));
    tbody.replaceChildren(...rows.map((u) => el('tr', {},
      el('td', {}, el('strong', { text: u.displayName }), u.title ? el('span', { class: 'sub', text: u.title }) : null),
      el('td', { class: 'mono', text: u.username }),
      el('td', {}, el('span', { class: `pill ${u.role}`, text: u.role })),
      el('td', { text: u.seat ? `${podName.get(u.seat.podId) ?? '?'} · ${u.seat.seatIndex + 1}` : '—' }),
      el('td', {},
        el('div', { class: 'row' },
          el('span', { class: `dot${u.online ? ' on' : ''}`, title: u.online ? 'Online' : 'Offline' }),
          u.isActive ? null : el('span', { class: 'pill off', text: 'disabled' }),
          u.mustChangePassword ? el('span', { class: 'pill warn', text: 'first login pending' }) : null)),
      el('td', { text: u.lastLoginAt ? timeLabel(u.lastLoginAt) : 'never' }),
      el('td', {}, el('div', { class: 'actions' },
        el('button', { class: 'btn small', type: 'button', text: 'Edit', onclick: () => openEditUser(u) }),
        el('button', { class: 'btn small', type: 'button', text: 'Reset password', onclick: () => resetPassword(u) }),
        u.id === me.id ? null : el('button', { class: 'btn small', type: 'button', text: 'Sign out', title: 'Revoke all sessions', onclick: () => revoke(u) }),
        u.id === me.id ? null : el('button', { class: `btn small${u.isActive ? ' danger' : ''}`, type: 'button', text: u.isActive ? 'Disable' : 'Enable', onclick: () => setActive(u, !u.isActive) }))))));
  };
  render();

  const search = el('input', { class: 'input', type: 'search', placeholder: 'Search name or username', value: peopleFilter.q, oninput: (e) => { peopleFilter.q = e.target.value; render(); } });
  const role = el('select', { class: 'input', onchange: (e) => { peopleFilter.role = e.target.value; render(); } },
    ...[['', 'All roles'], ['student', 'Students'], ['instructor', 'Instructors'], ['admin', 'Admins']].map(([v, t]) => el('option', { value: v, text: t, selected: v === peopleFilter.role })));

  return [
    head('People', `${users.length} accounts. Usernames are permanent; display names can change.`,
      search, role, refreshButton(), el('button', { class: 'btn primary', type: 'button', text: 'Add person', onclick: openCreateUser })),
    el('div', { class: 'table-wrap' }, el('table', {},
      el('thead', {}, el('tr', {}, ...['Name', 'Username', 'Role', 'Seat', 'Status', 'Last login', 'Actions'].map((h) => el('th', { text: h })))),
      tbody)),
  ];
}

function roleSelect(value) {
  return el('select', { class: 'input', name: 'role' }, ...['student', 'instructor', 'admin'].map((r) => el('option', { value: r, text: r, selected: r === value })));
}

function openCreateUser() {
  const username = el('input', { class: 'input', name: 'username', maxlength: '32', autocomplete: 'off', placeholder: 'first.last', required: true });
  const displayName = el('input', { class: 'input', name: 'displayName', maxlength: '60', required: true });
  const title = el('input', { class: 'input', name: 'title', maxlength: '40', placeholder: 'Optional badge, e.g. Team Lead' });
  const role = roleSelect('student');
  const err = el('p', { class: 'error-text', role: 'alert' });
  const form = el('form', { class: 'stack' },
    el('div', { class: 'field' }, el('label', { text: 'Username (a-z, 0-9, . _ -)' }), username),
    el('div', { class: 'field' }, el('label', { text: 'Display name' }), displayName),
    el('div', { class: 'field' }, el('label', { text: 'Title' }), title),
    el('div', { class: 'field' }, el('label', { text: 'Role' }), role),
    err,
    el('button', { class: 'btn primary', type: 'submit', text: 'Create account' }));
  const dlg = modal('Add person', form);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    try {
      const res = await api('/api/admin/users', { method: 'POST', body: { username: username.value, displayName: displayName.value, title: title.value, role: role.value } });
      dlg.close();
      showSecret('Account created', res.user.username, res.tempPassword);
      go('people');
    } catch (e2) {
      err.textContent = e2.message;
    }
  });
}

function openEditUser(u) {
  const displayName = el('input', { class: 'input', value: u.displayName, maxlength: '60' });
  const title = el('input', { class: 'input', value: u.title, maxlength: '40' });
  const role = roleSelect(u.role);
  role.disabled = u.id === me.id;
  const err = el('p', { class: 'error-text', role: 'alert' });
  const form = el('form', { class: 'stack' },
    el('div', { class: 'field' }, el('label', { text: 'Display name' }), displayName),
    el('div', { class: 'field' }, el('label', { text: 'Title / badge' }), title),
    el('div', { class: 'field' }, el('label', { text: 'Role' }), role),
    el('p', { class: 'muted', text: 'Changing a student to another role removes them from their seat.' }),
    err,
    el('button', { class: 'btn primary', type: 'submit', text: 'Save changes' }));
  const dlg = modal(`Edit ${u.displayName}`, form);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const body = { displayName: displayName.value, title: title.value };
      if (u.id !== me.id) body.role = role.value;
      await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body });
      dlg.close();
      toast('Saved', 'success');
      go('people');
    } catch (e2) {
      err.textContent = e2.message;
    }
  });
}

async function resetPassword(u) {
  if (!confirm(`Reset password for ${u.displayName}? Their current sessions will be signed out.`)) return;
  try {
    const { tempPassword } = await api(`/api/admin/users/${u.id}/reset-password`, { method: 'POST' });
    showSecret('Password reset', u.username, tempPassword);
    go('people');
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function revoke(u) {
  try {
    await api(`/api/admin/users/${u.id}/revoke-sessions`, { method: 'POST' });
    toast(`${u.displayName} was signed out everywhere.`, 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function setActive(u, isActive) {
  if (!isActive && !confirm(`Disable ${u.displayName}? They will be signed out and lose their seat.`)) return;
  try {
    await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: { isActive } });
    toast(isActive ? 'Account enabled' : 'Account disabled', 'success');
    go('people');
  } catch (err) {
    toast(err.message, 'error');
  }
}

// ------------------------------------------------------------ seating
async function seating() {
  const [{ users }, { pods, seats }] = await Promise.all([api('/api/admin/users'), api('/api/admin/pods')]);
  const students = users.filter((u) => u.role === 'student' && u.isActive);
  const byId = new Map(students.map((u) => [u.id, u]));
  const occupant = new Map(seats.map((s) => [`${s.podId}:${s.seatIndex}`, s.userId]));
  const seatOf = new Map(seats.map((s) => [s.userId, s]));
  const podName = new Map(pods.map((p) => [p.id, p.name]));
  const unseated = students.filter((u) => !seatOf.has(u.id));

  async function assign(podId, seatIndex, userId) {
    const currentId = occupant.get(`${podId}:${seatIndex}`);
    try {
      if (currentId && currentId !== userId) await api('/api/admin/seats', { method: 'PUT', body: { userId: currentId, podId: null } });
      if (userId) await api('/api/admin/seats', { method: 'PUT', body: { userId, podId, seatIndex } });
      toast('Seating updated', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
    go('seating');
  }

  const podCards = pods.map((p) => el('section', { class: 'panel pod-card', style: { '--c': p.color } },
    el('h2', {}, el('span', { text: p.name }), el('span', { class: 'pill', text: `${seats.filter((s) => s.podId === p.id).length}/${p.capacity}` })),
    ...Array.from({ length: p.capacity }, (_, i) => {
      const uid = occupant.get(`${p.id}:${i}`);
      const select = el('select', { class: 'input', 'aria-label': `${p.name} seat ${i + 1}`, onchange: (e) => assign(p.id, i, Number(e.target.value) || null) },
        el('option', { value: '', text: '— empty —' }),
        ...students.map((u) => {
          const s = seatOf.get(u.id);
          const where = s && !(s.podId === p.id && s.seatIndex === i) ? ` (${podName.get(s.podId)})` : '';
          return el('option', { value: u.id, text: u.displayName + where, selected: u.id === uid });
        }));
      return el('div', { class: 'seat-row' }, el('span', { class: 'muted', text: `Seat ${i + 1}` }), select);
    })));

  return [
    head('Seating', 'Assign or move students. Changes animate live in everyone\u2019s classroom.', refreshButton()),
    el('div', { class: 'panel' },
      el('h2', { text: `Unseated students (${unseated.length})` }),
      el('p', { class: 'muted', text: unseated.length ? unseated.map((u) => u.displayName).join(', ') : 'Everyone has a seat.' })),
    el('div', { class: 'pods-grid' }, ...podCards),
    byId.size ? null : el('p', { class: 'muted', text: 'No active students yet.' }),
  ];
}

// ------------------------------------------------------------ tables
async function tables() {
  const { pods } = await api('/api/admin/pods');
  return [
    head('Tables', 'Rename tables, change topics and colours.', refreshButton()),
    el('div', { class: 'pods-grid' }, ...pods.map((p) => {
      const name = el('input', { class: 'input', value: p.name, maxlength: '40' });
      const topic = el('input', { class: 'input', value: p.topic, maxlength: '60' });
      const color = el('input', { class: 'input', type: 'color', value: p.color });
      const form = el('form', { class: 'panel pod-card stack', style: { '--c': p.color } },
        el('h2', { text: p.name }),
        el('div', { class: 'field' }, el('label', { text: 'Name' }), name),
        el('div', { class: 'field' }, el('label', { text: 'Topic' }), topic),
        el('div', { class: 'field' }, el('label', { text: `Colour · ${p.capacity} seats` }), color),
        el('button', { class: 'btn primary', type: 'submit', text: 'Save' }));
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await api(`/api/admin/pods/${p.id}`, { method: 'PATCH', body: { name: name.value, topic: topic.value, color: color.value } });
          toast('Table updated', 'success');
          go('tables');
        } catch (err) {
          toast(err.message, 'error');
        }
      });
      return form;
    })),
  ];
}

// ------------------------------------------------------------ features
const FLAGS = [
  ['chatEnabled', 'Chat', 'Students can use chat (staff always can).'],
  ['dmEnabled', 'Direct messages', 'Allow 1-to-1 private chats between students.'],
  ['seatChangeEnabled', 'Seat changes', 'Students can click an empty chair to move tables.'],
  ['activityPanelEnabled', 'Activity panel', 'Show the live activity feed in the classroom.'],
  ['bigScreensEnabled', 'Front screens', 'Show slides, live code and dashboard on the big screens.'],
  ['autoRotateDefault', '360° rotation by default', 'Camera slowly orbits when people enter.'],
  ['nameTagsDefault', 'Name tags by default', 'Show everyone\u2019s name above their head.'],
];

async function features() {
  const { settings } = await api('/api/admin/settings');
  const patch = async (body, msg = 'Saved') => {
    try {
      await api('/api/admin/settings', { method: 'PATCH', body });
      toast(msg, 'success');
    } catch (err) {
      toast(err.message, 'error');
      go('features');
    }
  };

  const toggles = FLAGS.map(([key, label, help]) => el('div', { class: 'setting' },
    el('div', {}, el('strong', { text: label }), el('p', { text: help })),
    el('label', { class: 'switch' },
      el('input', { type: 'checkbox', checked: settings[key], 'aria-label': label, onchange: (e) => patch({ [key]: e.target.checked }) }),
      el('span', { class: 'track' }))));

  const title = el('input', { class: 'input', value: settings.classroomTitle, maxlength: '60' });
  const subtitle = el('input', { class: 'input', value: settings.subtitle, maxlength: '80' });
  const brandForm = el('form', { class: 'stack' },
    el('div', { class: 'field' }, el('label', { text: 'Classroom name' }), title),
    el('div', { class: 'field' }, el('label', { text: 'Subtitle' }), subtitle),
    el('button', { class: 'btn primary', type: 'submit', text: 'Save branding' }));
  brandForm.addEventListener('submit', (e) => { e.preventDefault(); patch({ classroomTitle: title.value, subtitle: subtitle.value }); });

  const ann = el('textarea', { class: 'input', rows: '3', maxlength: '280', placeholder: 'e.g. Quiz starts at 3 PM — be at your tables!' });
  ann.value = settings.announcement;
  const annForm = el('form', { class: 'stack' },
    ann,
    el('div', { class: 'row' },
      el('button', { class: 'btn primary', type: 'submit', text: 'Publish' }),
      el('button', { class: 'btn', type: 'button', text: 'Clear', onclick: () => { ann.value = ''; patch({ announcement: '' }, 'Announcement cleared'); } })));
  annForm.addEventListener('submit', (e) => { e.preventDefault(); patch({ announcement: ann.value }, 'Announcement published'); });

  return [
    head('Features', 'Turn classroom features on or off. Changes apply live for everyone.'),
    el('div', { class: 'settings-grid' },
      el('section', { class: 'panel' }, el('h2', { text: 'Feature switches' }), ...toggles),
      el('div', { class: 'stack' },
        el('section', { class: 'panel' }, el('h2', { text: 'Announcement banner' }), annForm),
        el('section', { class: 'panel' }, el('h2', { text: 'Branding' }), brandForm))),
  ];
}

// ------------------------------------------------------------ moderation
let modChannel = '';
async function moderation() {
  const params = new URLSearchParams({ limit: '100' });
  if (modChannel) params.set('channel', modChannel);
  const { messages } = await api(`/api/admin/messages?${params}`);
  const filter = el('select', { class: 'input', onchange: (e) => { modChannel = e.target.value; go('moderation'); } },
    ...[['', 'All public channels'], ['global', 'Everyone'], ['pod', 'Table chats']].map(([v, t]) => el('option', { value: v, text: t, selected: v === modChannel })));

  const rows = messages.map((m) => el('tr', {},
    el('td', { text: timeLabel(m.createdAt) }),
    el('td', { text: m.senderName }),
    el('td', { text: m.channel === 'global' ? 'Everyone' : m.podName }),
    el('td', { class: `msg-cell${m.deleted ? ' deleted' : ''}`, text: m.deleted ? `[removed] ${m.body}` : m.body }),
    el('td', {}, m.deleted ? null : el('button', { class: 'btn small danger', type: 'button', text: 'Remove', onclick: async () => {
      try {
        await api(`/api/admin/messages/${m.id}`, { method: 'DELETE' });
        toast('Message removed', 'success');
        go('moderation');
      } catch (err) {
        toast(err.message, 'error');
      }
    } }))));

  return [
    head('Moderation', 'Public and table chat. Direct messages stay private and are never shown here.', filter, refreshButton()),
    el('div', { class: 'table-wrap' }, el('table', {},
      el('thead', {}, el('tr', {}, ...['Time', 'From', 'Channel', 'Message', ''].map((h) => el('th', { text: h })))),
      el('tbody', {}, ...(rows.length ? rows : [el('tr', {}, el('td', { colspan: '5', class: 'muted', text: 'No messages yet.' }))])))),
  ];
}

// ------------------------------------------------------------ audit
async function audit() {
  const { entries } = await api('/api/admin/audit?limit=200');
  const rows = entries.map((a) => el('tr', {},
    el('td', { text: timeLabel(a.createdAt) }),
    el('td', { text: a.actorName ?? '—' }),
    el('td', { class: 'mono', text: a.action }),
    el('td', { text: a.target ?? '' }),
    el('td', { class: 'details', text: a.details ?? '', title: a.details ?? '' }),
    el('td', { class: 'mono', text: a.ip ?? '' })));
  return [
    head('Audit log', 'Security-relevant events: sign-ins, failures, admin changes and seat moves.', refreshButton()),
    el('div', { class: 'table-wrap' }, el('table', {},
      el('thead', {}, el('tr', {}, ...['Time', 'Actor', 'Action', 'Target', 'Details', 'IP'].map((h) => el('th', { text: h })))),
      el('tbody', {}, ...rows))),
  ];
}

// ------------------------------------------------------------ boot
async function boot() {
  me = await loadMe();
  if (!me || me.mustChangePassword) return location.replace('/');
  if (me.role !== 'admin') return location.replace('/classroom');
  document.querySelectorAll('#nav button').forEach((b) => b.addEventListener('click', () => go(b.dataset.section)));
  $('#logoutBtn').addEventListener('click', () => logout());
  go('overview');
}

boot().catch((err) => content.replaceChildren(el('p', { class: 'error-text', text: err.message })));
