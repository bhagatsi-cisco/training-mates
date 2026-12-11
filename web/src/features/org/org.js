import { api } from '../../shared/api.js';
import { el, toast, initials, firstName } from '../../shared/ui.js';
import { STATUSES, userColor } from '../../shared/constants.js';

const EMPTY = { todo: 0, in_progress: 0, blocked: 0, done: 0 };

/**
 * Org explorer: company → departments → teams → people, with live status and task load.
 * Built for managers/founders to see the whole operation in one place and drill down.
 */
export class OrgExplorer {
  constructor({ getUsers, getPods, isOnline, onFocusPod, onUserClick }) {
    Object.assign(this, { getUsers, getPods, isOnline, onFocusPod, onUserClick });
    this.expanded = new Set();
    this.units = [];
    this.stats = { byUser: {}, byPod: {} };
    this.search = el('input', { class: 'input', type: 'search', placeholder: 'Search people, teams, skills\u2026', 'aria-label': 'Search organisation', oninput: () => this.render() });
    this.tree = el('div', { class: 'org-tree' });
    this.summary = el('div', { class: 'org-summary' });
    this.drawer = el('aside', { class: 'org-drawer glass', 'aria-label': 'Org explorer' },
      el('header', {}, el('h2', { text: 'Org explorer' }), el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', text: '\u2715', onclick: () => this.toggle(false) })),
      this.summary, this.search, this.tree);
    document.body.append(this.drawer);
    this.isOpen = false;
  }

  async toggle(force) {
    this.isOpen = force ?? !this.isOpen;
    this.drawer.classList.toggle('open', this.isOpen);
    if (this.isOpen) await this.refresh();
  }

  async refresh() {
    try {
      const { units, taskStats } = await api('/api/org');
      this.units = units;
      this.stats = taskStats;
    } catch (err) {
      toast(err.message, 'error');
    }
    this.render();
  }

  rerenderIfOpen() {
    if (this.isOpen) this.render();
  }

  render() {
    const users = [...this.getUsers().values()];
    const pods = this.getPods();
    const q = this.search.value.trim().toLowerCase();
    const match = (u) => !q || u.displayName.toLowerCase().includes(q) || (u.title || '').toLowerCase().includes(q) || (u.statusText || '').toLowerCase().includes(q);

    const online = users.filter((u) => this.isOnline(u.id)).length;
    const blocked = Object.values(this.stats.byPod).reduce((n, s) => n + s.blocked, 0);
    const open = Object.values(this.stats.byPod).reduce((n, s) => n + s.todo + s.in_progress + s.blocked, 0);
    this.summary.replaceChildren(
      el('div', {}, el('strong', { text: String(online) }), el('small', { text: 'online' })),
      el('div', {}, el('strong', { text: String(pods.length) }), el('small', { text: 'teams' })),
      el('div', {}, el('strong', { text: String(open) }), el('small', { text: 'open tasks' })),
      el('div', { class: blocked ? 'warn' : '' }, el('strong', { text: String(blocked) }), el('small', { text: 'blocked' })));

    const personRow = (u) => {
      const st = STATUSES[u.status] ?? STATUSES.available;
      const s = this.stats.byUser[u.id] ?? EMPTY;
      return el('button', { type: 'button', class: 'org-person', onclick: () => this.onUserClick(u.id) },
        el('span', { class: 'avatar-chip', style: { '--c': userColor(u) }, text: initials(u.displayName) }),
        el('span', { class: 'person-name' }, el('strong', { text: u.displayName }),
          el('small', { style: { color: st.color }, text: u.statusText || st.label })),
        s.blocked ? el('span', { class: 'pill off', title: 'Blocked tasks', text: `${s.blocked} blocked` }) : null,
        s.todo + s.in_progress ? el('span', { class: 'pill', title: 'Open tasks', text: `${s.todo + s.in_progress} open` }) : null,
        el('span', { class: `dot${this.isOnline(u.id) ? ' on' : ''}` }));
    };

    const teamNode = (pod) => {
      const members = users.filter((u) => u.teamId === pod.id && match(u));
      if (q && !members.length && !pod.name.toLowerCase().includes(q)) return null;
      const s = this.stats.byPod[pod.id] ?? EMPTY;
      const lead = pod.leadUserId && this.getUsers().get(pod.leadUserId);
      const isOpen = this.expanded.has(`pod:${pod.id}`) || Boolean(q);
      const statusDots = el('span', { class: 'status-dots' }, ...members.slice(0, 12).map((u) => el('span', { class: 'dot', style: { background: (STATUSES[u.status] ?? STATUSES.available).color }, title: `${u.displayName}: ${(STATUSES[u.status] ?? STATUSES.available).label}` })));
      return el('div', { class: 'org-node team', style: { '--c': pod.color } },
        el('button', { type: 'button', class: 'org-head', 'aria-expanded': String(isOpen), onclick: () => { this.toggleNode(`pod:${pod.id}`); this.onFocusPod(pod.id); } },
          el('span', { class: 'caret', text: isOpen ? '\u25be' : '\u25b8' }),
          el('span', { class: 'swatch-dot' }),
          el('span', { class: 'org-title' }, el('strong', { text: pod.name }), el('small', { class: 'muted', text: `${pod.topic}${lead ? ` \u00b7 lead ${firstName(lead.displayName)}` : ''}` })),
          statusDots,
          el('span', { class: 'org-meta' }, `${members.filter((u) => this.isOnline(u.id)).length}/${members.length}`, s.blocked ? el('span', { class: 'pill off', text: `${s.blocked}!` }) : null)),
        isOpen ? el('div', { class: 'org-children' }, ...members.map(personRow)) : null);
    };

    const unitNode = (unit, depth = 0) => {
      const childUnits = this.units.filter((u) => u.parentId === unit.id);
      const teams = pods.filter((p) => p.unitId === unit.id);
      const lead = unit.leadUserId && this.getUsers().get(unit.leadUserId);
      const key = `unit:${unit.id}`;
      const isOpen = !this.expanded.has(`closed:${key}`) || Boolean(q);
      const children = [...childUnits.map((c) => unitNode(c, depth + 1)), ...teams.map(teamNode)].filter(Boolean);
      return el('div', { class: `org-node unit depth-${depth}`, style: { '--c': unit.color } },
        el('button', { type: 'button', class: 'org-head', 'aria-expanded': String(isOpen), onclick: () => this.toggleNode(`closed:${key}`) },
          el('span', { class: 'caret', text: isOpen ? '\u25be' : '\u25b8' }),
          el('span', { class: 'swatch-dot' }),
          el('span', { class: 'org-title' }, el('strong', { text: unit.name }), el('small', { class: 'muted', text: `${unit.kind}${lead ? ` \u00b7 led by ${lead.displayName}` : ''}` }))),
        isOpen ? el('div', { class: 'org-children' }, ...children) : null);
    };

    const roots = this.units.filter((u) => !u.parentId);
    const unplacedTeams = pods.filter((p) => !p.unitId || !this.units.some((u) => u.id === p.unitId));
    const staff = users.filter((u) => u.role !== 'student' && match(u));
    const noTeam = users.filter((u) => u.role === 'student' && !pods.some((p) => p.id === u.teamId) && match(u));
    this.tree.replaceChildren(
      staff.length ? el('div', { class: 'org-node staff' }, el('div', { class: 'org-section', text: 'Leadership & staff' }), ...staff.map(personRow)) : '',
      ...roots.map((u) => unitNode(u)),
      ...unplacedTeams.map(teamNode).filter(Boolean),
      noTeam.length ? el('div', { class: 'org-node' }, el('div', { class: 'org-section', text: 'Not in a team yet' }), ...noTeam.map(personRow)) : '');
  }

  toggleNode(key) {
    if (this.expanded.has(key)) this.expanded.delete(key);
    else this.expanded.add(key);
    this.render();
  }
}
