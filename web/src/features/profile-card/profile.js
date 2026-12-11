import { api } from '../../shared/api.js';
import { el, modal, toast, initials, timeLabel } from '../../shared/ui.js';
import { STATUSES, TASK_STATUSES, userColor } from '../../shared/constants.js';

/**
 * Full profile drill-down (status, team, skills, tasks, kudos). Used from the 3D room, chat and org explorer.
 * `actions` = { message(id), focus(id), kudos(id) } — omitted actions are hidden.
 */
export async function openProfile(userId, { me, pods, actions = {} }) {
  let profile;
  let chair;
  let online;
  let tasks = [];
  let kudos = [];
  try {
    [{ profile, chair, online }, { tasks }, { kudos }] = await Promise.all([
      api(`/api/users/${userId}`),
      api(`/api/tasks?assigneeId=${userId}&limit=50`),
      api(`/api/kudos?toId=${userId}&limit=10`),
    ]);
  } catch (err) {
    toast(err.message, 'error');
    return;
  }
  const isMe = userId === me.id;
  const team = pods.find((p) => p.id === profile.teamId);
  const seatPod = chair && pods.find((p) => p.id === chair.podId);
  const st = STATUSES[profile.status] ?? STATUSES.available;
  const canSeeTasks = me.role !== 'student' || isMe || (me.teamId && me.teamId === profile.teamId);
  const open = tasks.filter((t) => t.status !== 'done');

  const buttons = [];
  if (!isMe && actions.message) buttons.push(el('button', { class: 'btn primary small', type: 'button', text: 'Message', onclick: () => { dlg.close(); actions.message(userId); } }));
  if (actions.focus) buttons.push(el('button', { class: 'btn small', type: 'button', text: 'Find in room', onclick: () => { dlg.close(); actions.focus(userId); } }));
  if (!isMe && actions.kudos) buttons.push(el('button', { class: 'btn small', type: 'button', text: 'Give kudos', onclick: () => { dlg.close(); actions.kudos(userId); } }));
  if (isMe) buttons.push(el('a', { class: 'btn small', href: '/profile', text: 'Edit my profile' }));

  const body = el('div', { class: 'profile-view stack' },
    el('div', { class: 'row profile-head' },
      el('span', { class: 'avatar-chip big', style: { '--c': userColor(profile) }, text: initials(profile.displayName) }),
      el('div', {},
        el('h3', { text: profile.displayName }),
        profile.title ? el('div', { class: 'title', text: profile.title }) : null,
        el('div', { class: 'row' },
          el('span', { class: `dot${online ? ' on' : ''}` }),
          el('small', { class: 'muted', text: `${profile.role} \u00b7 ${online ? 'online' : profile.lastLoginAt ? `last seen ${timeLabel(profile.lastLoginAt)}` : 'offline'}` })))),
    el('div', { class: 'status-line', style: { '--c': st.color } }, el('span', { class: 'dot', style: { background: st.color } }),
      el('strong', { text: st.label }), profile.statusText ? el('span', { text: `\u2014 ${profile.statusText}` }) : null),
    el('dl', { class: 'facts' },
      el('dt', { text: 'Team' }), el('dd', { text: team ? `${team.name} \u00b7 ${team.topic}` : '\u2014' }),
      el('dt', { text: 'Sitting at' }), el('dd', { text: seatPod ? `${seatPod.name}` : 'Not seated' }),
      canSeeTasks ? el('dt', { text: 'Open tasks' }) : null,
      canSeeTasks ? el('dd', { text: `${open.length} open \u00b7 ${tasks.filter((t) => t.status === 'blocked').length} blocked \u00b7 ${tasks.length - open.length} done` }) : null),
    profile.bio ? el('p', { class: 'bio', text: profile.bio }) : null,
    profile.skills.length ? el('div', { class: 'chips' }, ...profile.skills.map((s) => el('span', { class: 'chip-tag', text: s }))) : null,
    profile.github ? el('a', { class: 'gh', href: `https://github.com/${encodeURIComponent(profile.github)}`, target: '_blank', rel: 'noopener noreferrer', text: `github.com/${profile.github}` }) : null,
    open.length ? el('section', {}, el('h4', { text: 'Working on' }), ...open.slice(0, 8).map((t) => el('div', { class: 'mini-task', style: { '--c': TASK_STATUSES[t.status].color } },
      el('span', { class: 'dot', style: { background: TASK_STATUSES[t.status].color } }), el('span', { text: t.title }), el('small', { class: 'muted', text: TASK_STATUSES[t.status].label })))) : null,
    kudos.length ? el('section', {}, el('h4', { text: `Kudos received (${kudos.length})` }), ...kudos.slice(0, 4).map((k) => el('p', { class: 'kudo-line', text: `\u201c${k.message}\u201d` }))) : null,
    el('div', { class: 'row' }, ...buttons));
  const dlg = modal(isMe ? 'Your profile' : 'Profile', body, { wide: true });
}
