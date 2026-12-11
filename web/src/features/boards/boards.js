import { api } from '../../shared/api.js';
import { el, modal, toast, timeLabel, firstName } from '../../shared/ui.js';
import { TASK_STATUSES, PRIORITIES, SPOTS } from '../../shared/constants.js';

const STAFF = new Set(['admin', 'instructor']);

/**
 * Data + UI for the three wall boards (notice, tasks, kudos). Keeps the 3D textures in sync
 * and opens a readable overlay when a board is clicked.
 */
export class Boards {
  constructor({ room, me, getUsers, getPods, settings, onSpot, onActivity }) {
    Object.assign(this, { room, me, getUsers, getPods, settings, onSpot, onActivity });
    this.data = { notice: [], tasks: [], fun: [] };
    this.dialog = null;
    this.openKind = null;
    this.mySpot = null;
  }

  nameOf = (id) => {
    const u = this.getUsers().get(id);
    return u ? (u.role === 'student' ? firstName(u.displayName) : u.displayName) : null;
  };

  podName = (id) => this.getPods().find((p) => p.id === id)?.name ?? null;

  get staff() {
    return STAFF.has(this.me.role);
  }

  ledPods() {
    return this.getPods().filter((p) => p.leadUserId === this.me.id).map((p) => p.id);
  }

  canManageTask(t) {
    if (this.staff) return true;
    const led = this.ledPods();
    if (!led.length) return false;
    if (t.podId && led.includes(t.podId)) return true;
    const a = t.assigneeId && this.getUsers().get(t.assigneeId);
    return Boolean(a && led.includes(a.teamId));
  }

  async loadAll() {
    await Promise.all(['notice', 'tasks', 'fun'].map((k) => this.reload(k)));
  }

  async reload(kind) {
    try {
      if (kind === 'notice') this.data.notice = (await api('/api/notices')).notices;
      if (kind === 'tasks') this.data.tasks = (await api('/api/tasks?limit=300')).tasks;
      if (kind === 'fun') this.data.fun = (await api('/api/kudos?limit=30')).kudos;
    } catch (err) {
      if (err.status !== 401) toast(err.message, 'error');
      return;
    }
    this.paint(kind);
    if (this.openKind === kind) this.renderBody();
  }

  repaintAll() {
    ['notice', 'tasks', 'fun'].forEach((k) => this.paint(k));
  }

  paint(kind) {
    if (kind === 'notice') this.room.boards.notice.update(this.data.notice, this.nameOf);
    if (kind === 'tasks') this.room.boards.tasks.update(this.data.tasks, this.nameOf, this.podName);
    if (kind === 'fun') this.room.boards.fun.update(this.data.fun, this.nameOf);
  }

  // ------------------------------------------------------------ overlay
  open(kind) {
    this.dialog?.close();
    this.openKind = kind;
    this.body = el('div', { class: 'board-body stack' });
    const atSpot = this.mySpot === kind;
    const walk = el('button', {
      class: 'btn small', type: 'button', text: atSpot ? 'Back to my seat' : `Walk to the ${SPOTS[kind].toLowerCase()}`,
      onclick: () => {
        this.mySpot = atSpot ? null : kind;
        this.onSpot(this.mySpot);
        this.dialog.close();
      },
    });
    const titles = { notice: 'Notice board', tasks: 'Task board', fun: 'Kudos wall' };
    this.dialog = modal(titles[kind], el('div', { class: 'stack' }, el('div', { class: 'row board-actions' }, walk), this.body), {
      wide: true,
      onClose: () => {
        this.openKind = null;
        this.dialog = null;
        this.onActivity(null);
      },
    });
    this.onActivity('reading');
    this.renderBody();
  }

  renderBody() {
    if (!this.body) return;
    const k = this.openKind;
    this.body.replaceChildren(...(k === 'notice' ? this.noticeView() : k === 'tasks' ? this.taskView() : this.kudosView()));
  }

  // ------------------------------------------------------------ notices
  noticeView() {
    const out = [];
    if (this.staff) {
      const title = el('input', { class: 'input', maxlength: '80', placeholder: 'Title', required: true });
      const body = el('textarea', { class: 'input', rows: '3', maxlength: '1000', placeholder: 'What should everyone know?', required: true });
      const kind = el('select', { class: 'input' }, el('option', { value: 'announcement', text: 'Announcement' }), el('option', { value: 'event', text: 'Event' }));
      const toChat = el('input', { type: 'checkbox', checked: true });
      const form = el('form', { class: 'panel-lite stack' },
        el('strong', { text: 'Post to the notice board' }), title, body,
        el('div', { class: 'row' }, kind, el('label', { class: 'switch' }, toChat, el('span', { class: 'track' }), 'Also post in Announcements chat'),
          el('button', { class: 'btn primary', type: 'submit', text: 'Publish' })));
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await api('/api/notices', { method: 'POST', body: { title: title.value, body: body.value, kind: kind.value, postToChat: toChat.checked } });
          toast('Published to the notice board', 'success');
        } catch (err) {
          toast(err.message, 'error');
        }
      });
      out.push(form);
    }
    const list = this.data.notice.map((n) => el('article', { class: `notice-card ${n.kind}` },
      el('header', {},
        el('span', { class: `pill ${n.kind}`, text: n.kind }),
        n.pinned ? el('span', { class: 'pill', text: 'pinned' }) : null,
        el('time', { class: 'muted', text: timeLabel(n.createdAt) })),
      el('h3', { text: n.title }),
      el('p', { text: n.body }),
      el('footer', { class: 'row' },
        el('small', { class: 'muted', text: n.kind === 'system' ? 'Training-Mates' : `by ${n.authorName ?? 'staff'}` }),
        this.staff && (n.kind !== 'system' || this.me.role === 'admin') ? el('span', { class: 'row' },
          el('button', { class: 'btn small', type: 'button', text: n.pinned ? 'Unpin' : 'Pin', onclick: () => this.noticeAction(n, 'PATCH', { pinned: !n.pinned }) }),
          el('button', { class: 'btn small danger', type: 'button', text: 'Delete', onclick: () => confirm('Delete this notice?') && this.noticeAction(n, 'DELETE') })) : null)));
    out.push(...(list.length ? list : [el('p', { class: 'muted', text: 'Nothing pinned yet.' })]));
    return out;
  }

  async noticeAction(n, method, body) {
    try {
      await api(`/api/notices/${n.id}`, { method, body });
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  // ------------------------------------------------------------ tasks
  taskView() {
    this.taskTab ??= 'mine';
    const users = this.getUsers();
    const myTeam = users.get(this.me.id)?.teamId;
    const filters = {
      mine: (t) => t.assigneeId === this.me.id,
      team: (t) => (myTeam && (t.podId === myTeam || users.get(t.assigneeId)?.teamId === myTeam)),
      all: () => true,
    };
    const tabs = el('div', { class: 'tabs inline', role: 'tablist' }, ...[['mine', 'My tasks'], ['team', 'My team'], ['all', 'Everything']].map(([key, label]) => el('button', {
      type: 'button', role: 'tab', class: 'tab', 'aria-selected': String(this.taskTab === key), text: label,
      onclick: () => { this.taskTab = key; this.renderBody(); },
    })));
    const out = [tabs];
    if (this.staff || this.ledPods().length) out.push(this.taskForm());
    const tasks = this.data.tasks.filter(filters[this.taskTab]);
    out.push(tasks.length ? el('div', { class: 'task-list' }, ...tasks.map((t) => this.taskRow(t))) : el('p', { class: 'muted', text: 'No tasks here. Enjoy the calm.' }));
    return out;
  }

  taskRow(t) {
    const manage = this.canManageTask(t);
    const editable = manage || t.assigneeId === this.me.id;
    const status = el('select', { class: 'input small', disabled: !editable, 'aria-label': 'Task status', onchange: (e) => this.updateTask(t, { status: e.target.value }) },
      ...Object.entries(TASK_STATUSES).map(([k, s]) => el('option', { value: k, text: s.label, selected: k === t.status })));
    return el('div', { class: `task-row ${t.status}`, style: { '--c': TASK_STATUSES[t.status].color } },
      el('div', { class: 'task-main' },
        el('strong', { text: t.title }),
        t.description ? el('p', { class: 'muted', text: t.description }) : null,
        el('div', { class: 'row meta' },
          el('span', { class: 'pill', style: { '--c': PRIORITIES[t.priority].color }, text: PRIORITIES[t.priority].label }),
          el('span', { class: 'muted', text: t.assigneeId ? `@${this.nameOf(t.assigneeId) ?? 'someone'}` : 'Unassigned' }),
          t.podId ? el('span', { class: 'muted', text: this.podName(t.podId) }) : null)),
      el('div', { class: 'row' }, status,
        manage ? el('button', { class: 'btn small danger', type: 'button', text: 'Delete', onclick: () => confirm('Delete this task?') && this.deleteTask(t) }) : null));
  }

  taskForm() {
    const users = [...this.getUsers().values()].filter((u) => u.role === 'student');
    const pods = this.staff ? this.getPods() : this.getPods().filter((p) => p.leadUserId === this.me.id);
    const title = el('input', { class: 'input', maxlength: '120', placeholder: 'What needs doing?', required: true });
    const desc = el('input', { class: 'input', maxlength: '2000', placeholder: 'Details (optional)' });
    const assignee = el('select', { class: 'input' }, el('option', { value: '', text: 'No assignee' }),
      ...users.filter((u) => this.staff || pods.some((p) => p.id === u.teamId)).map((u) => el('option', { value: u.id, text: u.displayName })));
    const pod = el('select', { class: 'input' }, el('option', { value: '', text: 'No team' }), ...pods.map((p) => el('option', { value: p.id, text: p.name })));
    const priority = el('select', { class: 'input' }, ...Object.entries(PRIORITIES).map(([k, p]) => el('option', { value: k, text: `${p.label} priority`, selected: k === 'medium' })));
    const form = el('form', { class: 'panel-lite stack' },
      el('strong', { text: 'Assign a task' }), title, desc,
      el('div', { class: 'row' }, assignee, pod, priority, el('button', { class: 'btn primary', type: 'submit', text: 'Create' })));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/tasks', { method: 'POST', body: {
          title: title.value, description: desc.value, priority: priority.value,
          assigneeId: Number(assignee.value) || null, podId: Number(pod.value) || null,
        } });
        toast('Task created', 'success');
      } catch (err) {
        toast(err.message, 'error');
      }
    });
    return form;
  }

  async updateTask(t, patch) {
    try {
      await api(`/api/tasks/${t.id}`, { method: 'PATCH', body: patch });
    } catch (err) {
      toast(err.message, 'error');
      this.renderBody();
    }
  }

  async deleteTask(t) {
    try {
      await api(`/api/tasks/${t.id}`, { method: 'DELETE' });
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  // ------------------------------------------------------------ kudos
  kudosView(preselect) {
    const out = [];
    if (this.settings().kudosEnabled) {
      const people = [...this.getUsers().values()].filter((u) => u.id !== this.me.id).sort((a, b) => a.displayName.localeCompare(b.displayName));
      const to = el('select', { class: 'input', 'aria-label': 'Who do you want to thank?' }, ...people.map((u) => el('option', { value: u.id, text: u.displayName, selected: u.id === (preselect ?? this.kudosTo) })));
      const msg = el('input', { class: 'input', maxlength: '140', placeholder: 'Thanks for…', required: true });
      const form = el('form', { class: 'panel-lite stack' }, el('strong', { text: 'Give kudos' }), el('div', { class: 'row' }, to, msg, el('button', { class: 'btn primary', type: 'submit', text: 'Send' })));
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await api('/api/kudos', { method: 'POST', body: { toId: Number(to.value), message: msg.value } });
          msg.value = '';
          toast('Kudos sent!', 'success');
        } catch (err) {
          toast(err.message, 'error');
        }
      });
      out.push(form);
    } else out.push(el('p', { class: 'muted', text: 'Kudos are turned off by the admin.' }));
    out.push(...this.data.fun.map((k) => el('div', { class: 'kudos-card' },
      el('strong', { text: `${this.nameOf(k.fromId) ?? 'Someone'} \u2192 ${this.nameOf(k.toId) ?? 'someone'}` }),
      el('p', { text: k.message }), el('time', { class: 'muted', text: timeLabel(k.createdAt) }))));
    return out;
  }

  openKudosFor(userId) {
    this.kudosTo = userId;
    this.open('fun');
  }
}
