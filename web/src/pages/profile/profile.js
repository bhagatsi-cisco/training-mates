import '../../shared/styles/base.css';
import '../../shared/styles/components.css';
import './profile.css';
import { api, loadMe, logout } from '../../shared/api.js';
import { el, $, toast, timeLabel } from '../../shared/ui.js';
import { STATUSES, TASK_STATUSES, PRIORITIES } from '../../shared/constants.js';
import { AvatarPreview } from '../../scene/preview.js';
import { appearanceForm } from '../../features/avatar-editor/editor.js';
import { openStatusPicker } from '../../features/status/status.js';
import { openPasswordDialog } from '../../features/account/password.js';

const root = $('#profile');

function section(title, ...children) {
  return el('section', { class: 'panel' }, el('h2', { text: title }), ...children);
}

async function boot() {
  const me = await loadMe();
  if (!me || me.mustChangePassword) return location.replace('/');
  $('#adminLink').hidden = me.role !== 'admin';
  $('#logoutBtn').addEventListener('click', () => logout());

  const [{ profile }, { tasks }, { kudos }, directory] = await Promise.all([
    api(`/api/users/${me.id}`),
    api(`/api/tasks?assigneeId=${me.id}&limit=100`),
    api(`/api/kudos?toId=${me.id}&limit=30`),
    api('/api/classroom'),
  ]);
  const { pods } = directory;
  const usersById = new Map(directory.users.map((u) => [u.id, u]));
  const team = pods.find((p) => p.id === profile.teamId);

  // ---------- identity card + character
  const stage = el('div', { class: 'preview-stage' });
  const statusLine = el('div', { class: 'status-line' });
  const paintStatus = (p) => {
    const st = STATUSES[p.status] ?? STATUSES.available;
    statusLine.style.setProperty('--c', st.color);
    statusLine.replaceChildren(el('span', { class: 'dot', style: { background: st.color } }), el('strong', { text: st.label }), p.statusText ? el('span', { text: `\u2014 ${p.statusText}` }) : '');
  };
  paintStatus(profile);

  const look = { ...profile.avatar };
  const saveLook = el('button', { class: 'btn primary', type: 'button', text: 'Save character' });
  saveLook.addEventListener('click', async () => {
    try {
      await api('/api/me/avatar', { method: 'PUT', body: look });
      toast('Character saved', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  const idCard = el('aside', { class: 'panel id-card stack' },
    stage,
    el('div', {}, el('h1', { text: profile.displayName }), profile.title ? el('div', { class: 'title', text: profile.title }) : null,
      el('p', { class: 'muted', text: `@${me.username} \u00b7 ${profile.role}${team ? ` \u00b7 ${team.name}` : ''}` })),
    statusLine,
    el('button', { class: 'btn', type: 'button', text: 'Change status', onclick: () => openStatusPicker({ user: profile, onSaved: (u) => { Object.assign(profile, u); paintStatus(profile); toast('Status updated', 'success'); } }) }));

  // ---------- about
  const title = el('input', { class: 'input', maxlength: '40', value: profile.title, placeholder: 'e.g. Backend engineer' });
  const bio = el('textarea', { class: 'input', rows: '4', maxlength: '280', placeholder: 'A few lines about you, what you are learning, what you love building\u2026' });
  bio.value = profile.bio;
  const skills = el('input', { class: 'input', value: profile.skills.join(', '), placeholder: 'Python, FastAPI, React, CI/CD' });
  const github = el('input', { class: 'input', maxlength: '39', value: profile.github, placeholder: 'GitHub username', autocomplete: 'off', spellcheck: 'false' });
  const about = el('form', { class: 'stack' },
    el('div', { class: 'row two' },
      el('div', { class: 'field' }, el('label', { text: 'Headline' }), title),
      el('div', { class: 'field' }, el('label', { text: 'GitHub' }), github)),
    el('div', { class: 'field' }, el('label', { text: 'Bio' }), bio),
    el('div', { class: 'field' }, el('label', { text: 'Skills (comma separated, up to 12)' }), skills),
    el('button', { class: 'btn primary', type: 'submit', text: 'Save profile' }));
  about.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/me/profile', { method: 'PUT', body: {
        title: title.value, bio: bio.value, github: github.value.trim(),
        skills: skills.value.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 12),
      } });
      toast('Profile saved', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  // ---------- tasks
  const taskRows = tasks.length ? tasks.map((t) => el('div', { class: `task-row ${t.status}`, style: { '--c': TASK_STATUSES[t.status].color } },
    el('div', { class: 'task-main' }, el('strong', { text: t.title }), t.description ? el('p', { class: 'muted', text: t.description }) : null,
      el('div', { class: 'row meta' }, el('span', { class: 'pill', style: { '--c': PRIORITIES[t.priority].color }, text: PRIORITIES[t.priority].label }),
        el('span', { class: 'muted', text: `updated ${timeLabel(t.updatedAt)}` }))),
    el('select', { class: 'input small', 'aria-label': 'Task status', onchange: async (e) => {
      try {
        await api(`/api/tasks/${t.id}`, { method: 'PATCH', body: { status: e.target.value } });
        toast('Task updated', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    } }, ...Object.entries(TASK_STATUSES).map(([k, s]) => el('option', { value: k, text: s.label, selected: k === t.status })))))
    : [el('p', { class: 'muted', text: 'No tasks assigned to you yet.' })];

  // ---------- kudos
  const kudosRows = kudos.length ? kudos.map((k) => el('div', { class: 'kudos-card' },
    el('strong', { text: `From ${usersById.get(k.fromId)?.displayName ?? 'a mate'}` }), el('p', { text: k.message }), el('time', { class: 'muted', text: timeLabel(k.createdAt) })))
    : [el('p', { class: 'muted', text: 'No kudos yet \u2014 go help a mate!' })];

  // ---------- security
  const sessionsBox = el('div', { class: 'stack' });
  async function loadSessions() {
    const { sessions } = await api('/api/me/sessions');
    sessionsBox.replaceChildren(...sessions.map((s) => el('div', { class: 'session-row' },
      el('div', {}, el('strong', { text: s.current ? 'This device' : (s.userAgent?.split(' ')[0] || 'Unknown device') }),
        el('small', { class: 'muted', text: `Signed in ${timeLabel(s.createdAt)} \u00b7 last seen ${timeLabel(s.lastSeenAt)}${s.ip ? ` \u00b7 ${s.ip}` : ''}` })),
      s.current ? el('span', { class: 'pill', style: { '--c': '#34d399' }, text: 'current' }) : null)));
  }
  await loadSessions();
  const handshakeSetting = el('input', { type: 'checkbox', checked: me.preferences?.handshakes !== false });
  handshakeSetting.addEventListener('change', async () => {
    const enabled = handshakeSetting.checked;
    handshakeSetting.disabled = true;
    try {
      await api('/api/me/preferences', { method: 'PUT', body: { handshakes: enabled } });
      toast('Handshake preference saved', 'success');
    } catch (error) {
      handshakeSetting.checked = !enabled;
      toast(error.message, 'error');
    } finally {
      handshakeSetting.disabled = false;
    }
  });
  const security = el('div', { class: 'stack' },
    el('div', { class: 'row' },
      el('button', { class: 'btn', type: 'button', text: 'Change password', onclick: openPasswordDialog }),
      el('button', { class: 'btn danger', type: 'button', text: 'Sign out other sessions', onclick: async () => {
        await api('/api/me/sessions/revoke-others', { method: 'POST' });
        toast('Other sessions signed out', 'success');
        loadSessions();
      } })),
    sessionsBox);

  root.replaceChildren(
    idCard,
    el('div', { class: 'profile-main stack' },
      section('About you', about),
      section('Character', appearanceForm(look, (l) => { Object.assign(look, l); preview.setLook(l); }), saveLook),
      section('Interactions', el('label', { class: 'switch' }, handshakeSetting, el('span', { class: 'track' }), 'Allow handshakes')),
      section(`My tasks (${tasks.filter((t) => t.status !== 'done').length} open)`, el('div', { class: 'task-list' }, ...taskRows)),
      section(`Kudos received (${kudos.length})`, el('div', { class: 'stack' }, ...kudosRows)),
      section('Security', security)));
  const preview = new AvatarPreview(stage, { ...profile, avatar: look });
}

boot().catch((err) => {
  if (err?.status === 401 || err?.status === 403) return location.replace('/');
  root.replaceChildren(el('p', { class: 'error-text', text: err.message }));
});
