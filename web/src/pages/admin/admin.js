import '../../shared/styles/base.css';
import '../../shared/styles/components.css';
import './admin.css';
import { api, loadMe, logout } from '../../shared/api.js';
import { el, $, toast, modal, timeLabel } from '../../shared/ui.js';
import { STATUSES, TASK_STATUSES, PRIORITIES, UNIT_KINDS } from '../../shared/constants.js';

const content = $('#content');
let me = null;
let current = 'overview';

const SECTIONS = { overview, people, org, seating, tables, tasks, notices, features, moderation, audit };

// ------------------------------------------------------------ helpers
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
    if (current === section) content.replaceChildren(...[nodes].flat().filter(Boolean));
  } catch (err) {
    if (err.status === 401 || err.status === 403) return location.replace('/');
    content.replaceChildren(el('p', { class: 'error-text', text: err.message }));
  }
}

const refreshButton = () => el('button', { class: 'btn small', type: 'button', text: 'Refresh', onclick: () => go(current) });

/** Runs an API call, toasts the outcome and re-renders the current section. */
async function act(fn, success) {
  try {
    await fn();
    if (success) toast(success, 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
  go(current);
}

const options = (items, selected, empty) => [
  ...(empty ? [el('option', { value: '', text: empty })] : []),
  ...items.map(([v, t]) => el('option', { value: v, text: t, selected: String(v) === String(selected ?? '') })),
];
const field = (label, input) => el('div', { class: 'field' }, el('label', { text: label }), input);
const numOrNull = (v) => (v === '' ? null : Number(v));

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

async function directory() {
  const [{ users }, { pods, chairs }] = await Promise.all([api('/api/admin/users'), api('/api/admin/pods')]);
  return { users, pods, chairs, podName: new Map(pods.map((p) => [p.id, p.name])) };
}

// ------------------------------------------------------------ overview
async function overview() {
  const o = await api('/api/admin/overview');
  const card = (label, value) => el('div', { class: 'card' }, el('small', { text: label }), el('strong', { text: String(value) }));
  const bar = (entries, palette) => el('div', { class: 'stack-bar' }, ...entries.filter(([, n]) => n).map(([k, n]) => el('span', {
    style: { '--c': palette[k]?.color ?? '#64748b', flex: String(n) }, title: `${palette[k]?.label ?? k}: ${n}`, text: `${palette[k]?.label ?? k} ${n}`,
  })));
  return [
    head('Overview', 'The whole operation at a glance.', refreshButton()),
    el('div', { class: 'cards' },
      card('Online now', o.online),
      card('Active people', `${o.activeUsers}/${o.users}`),
      card('Seated', `${o.seated}/${o.chairs} chairs`),
      card('Messages today', o.messagesToday),
      card('Pending first login', o.pendingPasswordChange)),
    el('section', { class: 'panel' }, el('h2', { text: 'What people are doing' }), bar(Object.entries(o.statuses), STATUSES)),
    el('section', { class: 'panel' }, el('h2', { text: 'Task pipeline' }), Object.keys(o.tasks).length ? bar(Object.entries(o.tasks), TASK_STATUSES) : el('p', { class: 'muted', text: 'No tasks yet.' })),
    el('div', { class: 'panel' },
      el('h2', { text: 'Quick actions' }),
      el('div', { class: 'row' },
        el('button', { class: 'btn', type: 'button', text: 'Add a person', onclick: () => go('people').then(() => openCreateUser()) }),
        el('button', { class: 'btn', type: 'button', text: 'Post a notice', onclick: () => go('notices') }),
        el('button', { class: 'btn', type: 'button', text: 'Assign tasks', onclick: () => go('tasks') }),
        el('button', { class: 'btn', type: 'button', text: 'Organisation', onclick: () => go('org') }),
        el('a', { class: 'btn', href: '/classroom', text: 'Enter classroom' }))),
  ];
}

// ------------------------------------------------------------ people
const peopleFilter = { q: '', role: '', team: '' };

async function people() {
  const { users, pods, podName } = await directory();
  const tbody = el('tbody');
  const render = () => {
    const q = peopleFilter.q.toLowerCase();
    const rows = users.filter((u) => (!peopleFilter.role || u.role === peopleFilter.role)
      && (!peopleFilter.team || String(u.teamId) === peopleFilter.team)
      && (!q || u.displayName.toLowerCase().includes(q) || u.username.includes(q)));
    tbody.replaceChildren(...rows.map((u) => {
      const st = STATUSES[u.status] ?? STATUSES.available;
      return el('tr', {},
        el('td', {}, el('strong', { text: u.displayName }), u.title ? el('span', { class: 'sub', text: u.title }) : null),
        el('td', { class: 'mono', text: u.username }),
        el('td', {}, el('span', { class: `pill ${u.role}`, text: u.role })),
        el('td', { text: podName.get(u.teamId) ?? '—' }),
        el('td', {}, el('span', { class: 'pill', style: { '--c': st.color }, text: u.statusText || st.label })),
        el('td', {}, el('div', { class: 'row' },
          el('span', { class: `dot${u.online ? ' on' : ''}`, title: u.online ? 'Online' : 'Offline' }),
          u.isActive ? null : el('span', { class: 'pill off', text: 'disabled' }),
          u.mustChangePassword ? el('span', { class: 'pill warn', text: 'first login pending' }) : null)),
        el('td', { text: u.lastLoginAt ? timeLabel(u.lastLoginAt) : 'never' }),
        el('td', {}, el('div', { class: 'actions' },
          el('button', { class: 'btn small', type: 'button', text: 'Edit', onclick: () => openEditUser(u, pods) }),
          el('button', { class: 'btn small', type: 'button', text: 'Reset password', onclick: () => resetPassword(u) }),
          u.id === me.id ? null : el('button', { class: 'btn small', type: 'button', text: 'Sign out', title: 'Revoke all sessions', onclick: () => act(() => api(`/api/admin/users/${u.id}/revoke-sessions`, { method: 'POST' }), `${u.displayName} was signed out everywhere.`) }),
          u.id === me.id ? null : el('button', { class: `btn small${u.isActive ? ' danger' : ''}`, type: 'button', text: u.isActive ? 'Disable' : 'Enable', onclick: () => setActive(u, !u.isActive) }))));
    }));
  };
  render();

  const search = el('input', { class: 'input', type: 'search', placeholder: 'Search name or username', value: peopleFilter.q, oninput: (e) => { peopleFilter.q = e.target.value; render(); } });
  const role = el('select', { class: 'input', onchange: (e) => { peopleFilter.role = e.target.value; render(); } },
    ...options([['student', 'Students'], ['instructor', 'Instructors'], ['admin', 'Admins']], peopleFilter.role, 'All roles'));
  const team = el('select', { class: 'input', onchange: (e) => { peopleFilter.team = e.target.value; render(); } },
    ...options(pods.map((p) => [p.id, p.name]), peopleFilter.team, 'All teams'));

  return [
    head('People', `${users.length} accounts. Usernames are permanent; display names can change.`,
      search, role, team, refreshButton(), el('button', { class: 'btn primary', type: 'button', text: 'Add person', onclick: () => openCreateUser(pods) })),
    el('div', { class: 'table-wrap' }, el('table', {},
      el('thead', {}, el('tr', {}, ...['Name', 'Username', 'Role', 'Team', 'Status', 'Account', 'Last login', 'Actions'].map((h) => el('th', { text: h })))),
      tbody)),
  ];
}

const roleSelect = (value) => el('select', { class: 'input' }, ...options([['student', 'student'], ['instructor', 'instructor'], ['admin', 'admin']], value));

async function openCreateUser(pods) {
  pods ??= (await api('/api/admin/pods')).pods;
  const username = el('input', { class: 'input', maxlength: '32', autocomplete: 'off', placeholder: 'first.last', required: true });
  const displayName = el('input', { class: 'input', maxlength: '60', required: true });
  const title = el('input', { class: 'input', maxlength: '40', placeholder: 'Optional badge, e.g. Team Lead' });
  const role = roleSelect('student');
  const team = el('select', { class: 'input', required: true }, ...options(pods.map((p) => [p.id, p.name]), pods[0]?.id, 'No team'));
  role.addEventListener('change', () => {
    team.required = role.value === 'student';
    if (role.value !== 'student') team.value = '';
    else if (!team.value && pods.length) team.value = String(pods[0].id);
  });
  const err = el('p', { class: 'error-text', role: 'alert' });
  const form = el('form', { class: 'stack' },
    field('Username (a-z, 0-9, . _ -)', username), field('Display name', displayName), field('Title', title),
    el('div', { class: 'row two' }, field('Role', role), field('Team', team)),
    err, el('button', { class: 'btn primary', type: 'submit', text: 'Create account' }));
  const dlg = modal('Add person', form);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    try {
      const res = await api('/api/admin/users', { method: 'POST', body: { username: username.value, displayName: displayName.value, title: title.value, role: role.value, teamId: role.value === 'student' ? numOrNull(team.value) : null } });
      dlg.close();
      showSecret('Account created', res.user.username, res.tempPassword);
      go('people');
    } catch (e2) {
      err.textContent = e2.message;
    }
  });
}

function openEditUser(u, pods) {
  const displayName = el('input', { class: 'input', value: u.displayName, maxlength: '60' });
  const title = el('input', { class: 'input', value: u.title, maxlength: '40' });
  const role = roleSelect(u.role);
  role.disabled = u.id === me.id;
  const team = el('select', { class: 'input' }, ...options(pods.map((p) => [p.id, p.name]), u.teamId, 'No team'));
  const err = el('p', { class: 'error-text', role: 'alert' });
  const form = el('form', { class: 'stack' },
    field('Display name', displayName), field('Title / badge', title),
    el('div', { class: 'row two' }, field('Role', role), field('Team (home pod)', team)),
    el('p', { class: 'muted', text: 'Changing a student to another role removes them from their chair.' }),
    err, el('button', { class: 'btn primary', type: 'submit', text: 'Save changes' }));
  const dlg = modal(`Edit ${u.displayName}`, form);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const body = { displayName: displayName.value, title: title.value, teamId: numOrNull(team.value) };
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

function setActive(u, isActive) {
  if (!isActive && !confirm(`Disable ${u.displayName}? They will be signed out and lose their chair.`)) return;
  act(() => api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: { isActive } }), isActive ? 'Account enabled' : 'Account disabled');
}

// ------------------------------------------------------------ organisation
async function org() {
  const [{ units }, { users, pods }] = await Promise.all([api('/api/org'), directory()]);
  const staffAndStudents = users.filter((u) => u.isActive).map((u) => [u.id, u.displayName]);
  const unitOpts = (selected, exclude) => options(units.filter((u) => u.id !== exclude).map((u) => [u.id, `${u.name} (${u.kind})`]), selected, '— none —');

  const unitForm = (u = null) => {
    const name = el('input', { class: 'input', maxlength: '60', value: u?.name ?? '', required: true, placeholder: 'e.g. Platform Engineering' });
    const kind = el('select', { class: 'input' }, ...options(UNIT_KINDS.map((k) => [k, k]), u?.kind ?? 'department'));
    const parent = el('select', { class: 'input' }, ...unitOpts(u?.parentId, u?.id));
    const lead = el('select', { class: 'input' }, ...options(staffAndStudents, u?.leadUserId, '— no lead —'));
    const color = el('input', { class: 'input', type: 'color', value: u?.color ?? '#818cf8' });
    const form = el('form', { class: 'stack' },
      el('div', { class: 'row two' }, field('Name', name), field('Kind', kind)),
      el('div', { class: 'row two' }, field('Parent', parent), field('Leader', lead)),
      field('Colour', color),
      el('button', { class: 'btn primary', type: 'submit', text: u ? 'Save unit' : 'Create unit' }));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const body = { name: name.value, kind: kind.value, parentId: numOrNull(parent.value), leadUserId: numOrNull(lead.value), color: color.value };
      act(() => api(u ? `/api/admin/units/${u.id}` : '/api/admin/units', { method: u ? 'PATCH' : 'POST', body }), u ? 'Unit saved' : 'Unit created');
      document.querySelector('.modal-backdrop')?.remove();
    });
    return form;
  };

  const renderUnit = (u, depth = 0) => {
    const children = units.filter((c) => c.parentId === u.id);
    const teams = pods.filter((p) => p.unitId === u.id);
    const lead = users.find((x) => x.id === u.leadUserId);
    return el('div', { class: 'org-admin-node', style: { '--c': u.color, '--d': String(depth) } },
      el('div', { class: 'row org-admin-head' },
        el('span', { class: 'swatch-dot' }),
        el('strong', { text: u.name }), el('span', { class: 'pill', text: u.kind }),
        el('span', { class: 'muted', text: lead ? `led by ${lead.displayName}` : 'no leader' }),
        el('span', { class: 'spacer' }),
        el('button', { class: 'btn small', type: 'button', text: 'Edit', onclick: () => modal(`Edit ${u.name}`, unitForm(u)) }),
        el('button', { class: 'btn small danger', type: 'button', text: 'Delete', onclick: () => confirm(`Delete ${u.name}?`) && act(() => api(`/api/admin/units/${u.id}`, { method: 'DELETE' }), 'Unit deleted') })),
      teams.length ? el('div', { class: 'chips' }, ...teams.map((p) => el('span', { class: 'chip-tag', text: `${p.name} \u00b7 ${users.filter((x) => x.teamId === p.id).length} people` }))) : null,
      ...children.map((c) => renderUnit(c, depth + 1)));
  };

  return [
    head('Organisation', 'Model your company: company \u2192 divisions \u2192 departments \u2192 teams (pods) \u2192 people. Assign teams to units under Tables.',
      refreshButton(), el('button', { class: 'btn primary', type: 'button', text: 'New unit', onclick: () => modal('New org unit', unitForm()) })),
    el('section', { class: 'panel' }, ...(units.length ? units.filter((u) => !u.parentId).map((u) => renderUnit(u)) : [el('p', { class: 'muted', text: 'No units yet. Start with a company.' })])),
  ];
}

// ------------------------------------------------------------ seating (chairs)
async function seating() {
  const { users, pods, chairs } = await directory();
  const students = users.filter((u) => u.role === 'student' && u.isActive);
  const seated = new Set(chairs.map((c) => c.occupantId).filter(Boolean));
  const unseated = students.filter((u) => !seated.has(u.id));

  const assign = (chair, userId) => act(async () => {
    if (chair.occupantId && chair.occupantId !== userId) await api('/api/admin/seats', { method: 'PUT', body: { userId: chair.occupantId, podId: null } });
    if (userId) await api('/api/admin/seats', { method: 'PUT', body: { userId, podId: chair.podId, slot: chair.slot } });
  }, 'Seating updated');

  const podCards = pods.map((p) => {
    const podChairs = chairs.filter((c) => c.podId === p.id);
    const rows = Array.from({ length: p.capacity }, (_, slot) => {
      const chair = podChairs.find((c) => c.slot === slot);
      if (!chair) {
        return el('div', { class: 'seat-row empty-slot' }, el('span', { class: 'muted', text: `Slot ${slot + 1}` }),
          el('button', { class: 'btn small', type: 'button', text: '+ Add chair', onclick: () => act(() => api(`/api/admin/pods/${p.id}/chairs`, { method: 'POST', body: { slot } }), 'Chair added') }));
      }
      const select = el('select', { class: 'input', 'aria-label': `${p.name} slot ${slot + 1}`, onchange: (e) => assign(chair, Number(e.target.value) || null) },
        el('option', { value: '', text: '— empty chair —' }),
        ...students.map((u) => el('option', { value: u.id, text: u.displayName, selected: u.id === chair.occupantId })));
      return el('div', { class: 'seat-row' }, el('span', { class: 'muted', text: `Slot ${slot + 1}` }),
        el('div', { class: 'row nowrap' }, select,
          chair.occupantId ? null : el('button', { class: 'icon-btn', type: 'button', title: 'Remove chair', 'aria-label': 'Remove chair', text: '\u2715', onclick: () => act(() => api(`/api/admin/chairs/${chair.id}`, { method: 'DELETE' }), 'Chair removed') })));
    });
    return el('section', { class: 'panel pod-card', style: { '--c': p.color } },
      el('h2', {}, el('span', { text: p.name }), el('span', { class: 'pill', text: `${podChairs.filter((c) => c.occupantId).length}/${podChairs.length} chairs \u00b7 ${p.capacity}/${p.maxSlots} slots` })),
      ...rows,
      p.capacity < p.maxSlots ? el('button', { class: 'btn small', type: 'button', text: '+ Add another slot', onclick: () => act(() => api(`/api/admin/pods/${p.id}/chairs`, { method: 'POST', body: { slot: p.capacity } }), 'Slot and chair added') }) : null);
  });

  return [
    head('Seating', 'Chairs are flexible: add or remove chairs per table, or seat people directly. Students can also carry their own chair.', refreshButton()),
    el('div', { class: 'panel' },
      el('h2', { text: `Looking for a seat (${unseated.length})` }),
      el('p', { class: 'muted', text: unseated.length ? unseated.map((u) => u.displayName).join(', ') : 'Everyone has a chair.' })),
    el('div', { class: 'pods-grid' }, ...podCards),
  ];
}

// ------------------------------------------------------------ tables (teams)
async function tables() {
  const [{ users, pods }, { units }] = await Promise.all([directory(), api('/api/org')]);
  return [
    head('Tables & teams', 'Each table is a team. Link it to an org unit and pick a team lead (leads can assign tasks to their team).', refreshButton()),
    el('div', { class: 'pods-grid' }, ...pods.map((p) => {
      const name = el('input', { class: 'input', value: p.name, maxlength: '40' });
      const topic = el('input', { class: 'input', value: p.topic, maxlength: '60' });
      const color = el('input', { class: 'input', type: 'color', value: p.color });
      const unit = el('select', { class: 'input' }, ...options(units.map((u) => [u.id, u.name]), p.unitId, '— no unit —'));
      const lead = el('select', { class: 'input' }, ...options(users.filter((u) => u.isActive && u.role !== 'admin').map((u) => [u.id, u.displayName]), p.leadUserId, '— no lead —'));
      const form = el('form', { class: 'panel pod-card stack', style: { '--c': p.color } },
        el('h2', { text: p.name }),
        field('Name', name), field('Topic', topic),
        el('div', { class: 'row two' }, field('Org unit', unit), field('Team lead', lead)),
        field(`Colour \u00b7 ${users.filter((u) => u.teamId === p.id).length} members`, color),
        el('button', { class: 'btn primary', type: 'submit', text: 'Save' }));
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        act(() => api(`/api/admin/pods/${p.id}`, { method: 'PATCH', body: {
          name: name.value, topic: topic.value, color: color.value, unitId: numOrNull(unit.value), leadUserId: numOrNull(lead.value),
        } }), 'Table updated');
      });
      return form;
    })),
  ];
}

// ------------------------------------------------------------ tasks
const taskFilter = { status: '', team: '' };

async function tasks() {
  const [{ tasks: list }, { users, pods, podName }] = await Promise.all([api('/api/tasks?limit=500'), directory()]);
  const name = new Map(users.map((u) => [u.id, u.displayName]));
  const people = users.filter((u) => u.isActive && u.role === 'student').map((u) => [u.id, u.displayName]);

  const title = el('input', { class: 'input', maxlength: '120', placeholder: 'Task title', required: true });
  const desc = el('input', { class: 'input', maxlength: '2000', placeholder: 'Details (optional)' });
  const assignee = el('select', { class: 'input' }, ...options(people, '', 'No assignee'));
  const team = el('select', { class: 'input' }, ...options(pods.map((p) => [p.id, p.name]), '', 'No team'));
  const priority = el('select', { class: 'input' }, ...options(Object.entries(PRIORITIES).map(([k, p]) => [k, p.label]), 'medium'));
  const form = el('form', { class: 'panel stack' }, el('h2', { text: 'Assign a task' }), title, desc,
    el('div', { class: 'row' }, assignee, team, priority, el('button', { class: 'btn primary', type: 'submit', text: 'Create task' })));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    act(() => api('/api/tasks', { method: 'POST', body: {
      title: title.value, description: desc.value, assigneeId: numOrNull(assignee.value), podId: numOrNull(team.value), priority: priority.value,
    } }), 'Task created');
  });

  const rows = list.filter((t) => (!taskFilter.status || t.status === taskFilter.status) && (!taskFilter.team || String(t.podId) === taskFilter.team))
    .map((t) => el('tr', {},
      el('td', {}, el('strong', { text: t.title }), t.description ? el('span', { class: 'sub', text: t.description }) : null),
      el('td', {}, el('span', { class: 'pill', style: { '--c': PRIORITIES[t.priority].color }, text: PRIORITIES[t.priority].label })),
      el('td', {}, el('select', { class: 'input small', onchange: (e) => act(() => api(`/api/tasks/${t.id}`, { method: 'PATCH', body: { assigneeId: numOrNull(e.target.value) } }), 'Reassigned') },
        ...options(people, t.assigneeId, 'Unassigned'))),
      el('td', { text: podName.get(t.podId) ?? '—' }),
      el('td', {}, el('select', { class: 'input small', onchange: (e) => act(() => api(`/api/tasks/${t.id}`, { method: 'PATCH', body: { status: e.target.value } }), 'Status updated') },
        ...options(Object.entries(TASK_STATUSES).map(([k, s]) => [k, s.label]), t.status))),
      el('td', { text: `${timeLabel(t.updatedAt)}${t.createdBy ? ` \u00b7 by ${name.get(t.createdBy) ?? '?'}` : ''}` }),
      el('td', {}, el('button', { class: 'btn small danger', type: 'button', text: 'Delete', onclick: () => confirm('Delete task?') && act(() => api(`/api/tasks/${t.id}`, { method: 'DELETE' }), 'Task deleted') }))));

  const statusF = el('select', { class: 'input', onchange: (e) => { taskFilter.status = e.target.value; go('tasks'); } },
    ...options(Object.entries(TASK_STATUSES).map(([k, s]) => [k, s.label]), taskFilter.status, 'All statuses'));
  const teamF = el('select', { class: 'input', onchange: (e) => { taskFilter.team = e.target.value; go('tasks'); } },
    ...options(pods.map((p) => [p.id, p.name]), taskFilter.team, 'All teams'));

  return [
    head('Tasks', 'Work shown on the task board wall. Assignees update their own status; team leads manage their team.', statusF, teamF, refreshButton()),
    form,
    el('div', { class: 'table-wrap' }, el('table', {},
      el('thead', {}, el('tr', {}, ...['Task', 'Priority', 'Assignee', 'Team', 'Status', 'Updated', ''].map((h) => el('th', { text: h })))),
      el('tbody', {}, ...(rows.length ? rows : [el('tr', {}, el('td', { colspan: '7', class: 'muted', text: 'No tasks match.' }))])))),
  ];
}

// ------------------------------------------------------------ notices
async function notices() {
  const { notices: list } = await api('/api/notices');
  const title = el('input', { class: 'input', maxlength: '80', placeholder: 'Title', required: true });
  const body = el('textarea', { class: 'input', rows: '3', maxlength: '1000', placeholder: 'Message for everyone', required: true });
  const kind = el('select', { class: 'input' }, ...options([['announcement', 'Announcement'], ['event', 'Event']], 'announcement'));
  const toChat = el('input', { type: 'checkbox', checked: true });
  const form = el('form', { class: 'panel stack' }, el('h2', { text: 'Post to the notice board' }), title, body,
    el('div', { class: 'row' }, kind, el('label', { class: 'switch' }, toChat, el('span', { class: 'track' }), 'Also post in Announcements chat'),
      el('button', { class: 'btn primary', type: 'submit', text: 'Publish' })));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    act(() => api('/api/notices', { method: 'POST', body: { title: title.value, body: body.value, kind: kind.value, postToChat: toChat.checked } }), 'Published');
  });
  return [
    head('Notice board', 'Pinned notices appear on the left wall of the classroom. System notices explain the app to newcomers.', refreshButton()),
    form,
    el('div', { class: 'stack' }, ...list.map((n) => el('article', { class: `notice-card ${n.kind}` },
      el('header', {}, el('span', { class: `pill ${n.kind}`, text: n.kind }), n.pinned ? el('span', { class: 'pill', text: 'pinned' }) : null,
        el('time', { class: 'muted', text: timeLabel(n.createdAt) })),
      el('h3', { text: n.title }), el('p', { text: n.body }),
      el('footer', { class: 'row' }, el('small', { class: 'muted', text: n.authorName ? `by ${n.authorName}` : 'Training-Mates' }),
        el('span', { class: 'row' },
          el('button', { class: 'btn small', type: 'button', text: n.pinned ? 'Unpin' : 'Pin', onclick: () => act(() => api(`/api/notices/${n.id}`, { method: 'PATCH', body: { pinned: !n.pinned } })) }),
          el('button', { class: 'btn small danger', type: 'button', text: 'Delete', onclick: () => confirm('Delete notice?') && act(() => api(`/api/notices/${n.id}`, { method: 'DELETE' }), 'Deleted') })))))),
  ];
}

// ------------------------------------------------------------ features
const FLAGS = [
  ['chatEnabled', 'Chat', 'Students can use chat (staff always can).'],
  ['dmEnabled', 'Direct messages', 'Allow 1-to-1 private chats between students.'],
  ['announcementsOpenToAll', 'Open announcements', 'Everyone can reply in the Announcements channel (otherwise staff only).'],
  ['seatChangeEnabled', 'Seat changes', 'Students can click an empty chair to move.'],
  ['chairCarryEnabled', 'Carry chairs', 'Students can carry their chair to a free spot at another table.'],
  ['kudosEnabled', 'Kudos', 'People can thank each other on the kudos wall.'],
  ['quizzesEnabled', 'Team quizzes', 'Instructors and team leads can run multiple-choice quizzes and team leaderboards.'],
  ['activityPanelEnabled', 'Activity panel', 'Show the live activity feed in the classroom.'],
  ['bigScreensEnabled', 'Front screens', 'Show slides, live code and dashboard on the big screens.'],
  ['nameTagsDefault', 'Name tags by default', 'Show everyone\u2019s name and status above their head.'],
];

async function features() {
  const { settings } = await api('/api/admin/settings');
  const patch = (body, msg = 'Saved') => api('/api/admin/settings', { method: 'PATCH', body })
    .then(() => toast(msg, 'success'))
    .catch((err) => { toast(err.message, 'error'); go('features'); });

  const toggles = FLAGS.map(([key, label, help]) => el('div', { class: 'setting' },
    el('div', {}, el('strong', { text: label }), el('p', { text: help })),
    el('label', { class: 'switch' },
      el('input', { type: 'checkbox', checked: settings[key], 'aria-label': label, onchange: (e) => patch({ [key]: e.target.checked }) }),
      el('span', { class: 'track' }))));

  const title = el('input', { class: 'input', value: settings.classroomTitle, maxlength: '60' });
  const subtitle = el('input', { class: 'input', value: settings.subtitle, maxlength: '80' });
  const brandForm = el('form', { class: 'stack' }, field('Space name', title), field('Subtitle', subtitle), el('button', { class: 'btn primary', type: 'submit', text: 'Save branding' }));
  brandForm.addEventListener('submit', (e) => { e.preventDefault(); patch({ classroomTitle: title.value, subtitle: subtitle.value }); });

  const ann = el('textarea', { class: 'input', rows: '3', maxlength: '280', placeholder: 'e.g. Quiz starts at 3 PM — be at your tables!' });
  ann.value = settings.announcement;
  const annForm = el('form', { class: 'stack' }, ann, el('div', { class: 'row' },
    el('button', { class: 'btn primary', type: 'submit', text: 'Publish banner' }),
    el('button', { class: 'btn', type: 'button', text: 'Clear', onclick: () => { ann.value = ''; patch({ announcement: '' }, 'Banner cleared'); } })));
  annForm.addEventListener('submit', (e) => { e.preventDefault(); patch({ announcement: ann.value }, 'Banner published'); });

  return [
    head('Features', 'Turn features on or off. Changes apply live for everyone.'),
    el('div', { class: 'settings-grid' },
      el('section', { class: 'panel' }, el('h2', { text: 'Feature switches' }), ...toggles),
      el('div', { class: 'stack' },
        el('section', { class: 'panel' }, el('h2', { text: 'Top banner (urgent)' }), annForm),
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
    ...options([['announcements', 'Announcements'], ['global', 'Everyone'], ['pod', 'Table chats']], modChannel, 'All public channels'));
  const label = { global: 'Everyone', announcements: 'Announcements' };
  const rows = messages.map((m) => el('tr', {},
    el('td', { text: timeLabel(m.createdAt) }),
    el('td', { text: m.senderName }),
    el('td', { text: label[m.channel] ?? m.podName }),
    el('td', { class: `msg-cell${m.deleted ? ' deleted' : ''}`, text: m.deleted ? `[removed] ${m.body}` : m.body }),
    el('td', {}, m.deleted ? null : el('button', { class: 'btn small danger', type: 'button', text: 'Remove', onclick: () => act(() => api(`/api/chat/messages/${m.id}`, { method: 'DELETE' }), 'Message removed') }))));
  return [
    head('Moderation', 'Public, table and announcement chat. Direct messages stay private and are never shown here.', filter, refreshButton()),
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
    head('Audit log', 'Security-relevant events: sign-ins, failures, admin changes, seat moves and tasks.', refreshButton()),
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
