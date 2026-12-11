import { api } from '../../shared/api.js';
import { el, toast, initials, timeLabel } from '../../shared/ui.js';
import { userColor } from '../../shared/constants.js';

const STAFF = new Set(['admin', 'instructor']);

/** Slide-in chat drawer: announcements, everyone, my table, and 1:1 direct messages. */
export class ChatPanel {
  constructor({ me, users, getMySeat, getPods, isOnline, onUserClick, onTyping = () => {} }) {
    Object.assign(this, { me, users, getMySeat, getPods, isOnline, onUserClick, onTyping });
    this.staff = STAFF.has(me.role);
    this.settings = { chatEnabled: true, dmEnabled: true, announcementsOpenToAll: true };
    this.threads = new Map();
    this.unread = new Map();
    this.tab = 'global';
    this.dmPeer = null;
    this.staffPodId = null;
    this.isOpen = false;
    this.tab = 'announcements';
    this.renderShell();
  }

  // ------------------------------------------------------------ keys / state
  currentKey() {
    if (this.tab === 'global' || this.tab === 'announcements') return this.tab;
    if (this.tab === 'pod') {
      const podId = this.staff ? this.staffPodId : this.getMySeat()?.podId;
      return podId ? `pod:${podId}` : null;
    }
    return this.dmPeer ? `dm:${this.dmPeer}` : null;
  }

  keyFor(msg) {
    if (msg.channel === 'global' || msg.channel === 'announcements') return msg.channel;
    if (msg.channel === 'pod') return `pod:${msg.podId}`;
    return `dm:${msg.senderId === this.me.id ? msg.recipientId : msg.senderId}`;
  }

  queryFor(key) {
    if (key === 'global' || key === 'announcements') return { channel: key };
    const [kind, id] = key.split(':');
    return kind === 'pod' ? { channel: 'pod', podId: Number(id) } : { channel: 'dm', peerId: Number(id) };
  }

  thread(key) {
    if (!this.threads.has(key)) this.threads.set(key, { messages: [], loaded: false, hasMore: true, loading: false });
    return this.threads.get(key);
  }

  // ------------------------------------------------------------ DOM
  renderShell() {
    this.fabBadge = el('span', { class: 'badge', hidden: true });
    this.fab = el('button', { class: 'chat-fab', type: 'button', 'aria-label': 'Open chat', onclick: () => this.toggle() },
      el('span', { class: 'chat-icon', 'aria-hidden': 'true' }), el('span', { text: 'Chat' }), this.fabBadge);

    this.tabBtns = {};
    this.tabBadges = {};
    const mkTab = (id, label) => {
      this.tabBadges[id] = el('span', { class: 'badge', hidden: true });
      this.tabBtns[id] = el('button', { type: 'button', role: 'tab', class: 'tab', onclick: () => this.setTab(id) }, label, this.tabBadges[id]);
      return this.tabBtns[id];
    };

    this.headTitle = el('strong');
    this.headSub = el('small', { class: 'muted' });
    this.backBtn = el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Back to people', text: '\u2190', onclick: () => { this.dmPeer = null; this.render(); } });
    this.podSelect = el('select', { class: 'input pod-select', 'aria-label': 'Table', onchange: (e) => { this.staffPodId = Number(e.target.value); this.render(); } });
    this.moreBtn = el('button', { class: 'btn small load-more', type: 'button', text: 'Load earlier messages', onclick: () => this.loadOlder() });
    this.list = el('ol', { class: 'messages', 'aria-live': 'polite' });
    this.scroller = el('div', { class: 'scroller' }, this.moreBtn, this.list);
    this.notice = el('div', { class: 'notice', hidden: true });
    this.input = el('textarea', { class: 'input', rows: '1', maxlength: '1000', placeholder: 'Message…', 'aria-label': 'Message' });
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        this.send();
      }
    });
    this.input.addEventListener('input', () => {
      this.input.style.height = 'auto';
      this.input.style.height = `${Math.min(120, this.input.scrollHeight)}px`;
      this.typingPing();
    });
    this.input.addEventListener('blur', () => this.typingStop());
    this.sendBtn = el('button', { class: 'btn primary', type: 'submit', text: 'Send' });
    this.composer = el('form', { class: 'composer', onsubmit: (e) => { e.preventDefault(); this.send(); } }, this.input, this.sendBtn);
    this.threadView = el('section', { class: 'thread' },
      el('div', { class: 'thread-head' }, this.backBtn, el('div', { class: 'thread-title' }, this.headTitle, this.headSub), this.podSelect),
      this.scroller, this.notice, this.composer);

    this.search = el('input', { class: 'input', type: 'search', placeholder: 'Search people', 'aria-label': 'Search people', oninput: () => this.renderPeople() });
    this.peopleList = el('ul', { class: 'people' });
    this.peopleView = el('section', { class: 'people-view' }, this.search, this.peopleList);

    this.drawer = el('aside', { class: 'chat-drawer glass', 'aria-label': 'Chat' },
      el('header', {}, el('h2', { text: 'Chat' }), el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close chat', text: '\u2715', onclick: () => this.toggle(false) })),
      el('nav', { class: 'tabs', role: 'tablist' }, mkTab('announcements', 'News'), mkTab('global', 'Everyone'), mkTab('pod', 'My table'), mkTab('dm', 'Direct')),
      this.threadView, this.peopleView);

    document.body.append(this.fab, this.drawer);
  }

  toggle(force) {
    this.isOpen = force ?? !this.isOpen;
    this.drawer.classList.toggle('open', this.isOpen);
    this.fab.classList.toggle('active', this.isOpen);
    if (this.isOpen) this.render();
  }

  setTab(tab) {
    this.tab = tab;
    this.render();
  }

  openDm(userId) {
    if (userId === this.me.id) return;
    this.tab = 'dm';
    this.dmPeer = userId;
    this.toggle(true);
  }

  applySettings(settings) {
    this.settings = settings;
    this.tabBtns.dm.hidden = !settings.dmEnabled && !this.staff;
    if (this.tab === 'dm' && this.tabBtns.dm.hidden) this.tab = 'global';
    this.fab.hidden = !settings.chatEnabled && !this.staff;
    if (this.fab.hidden) this.toggle(false);
    if (this.isOpen) this.render();
  }

  // ------------------------------------------------------------ rendering
  render() {
    for (const [id, b] of Object.entries(this.tabBtns)) b.setAttribute('aria-selected', String(id === this.tab));
    this.updateBadges();
    if (!this.isOpen) return;

    const showPeople = this.tab === 'dm' && !this.dmPeer;
    this.peopleView.hidden = !showPeople;
    this.threadView.hidden = showPeople;
    if (showPeople) return this.renderPeople();

    this.backBtn.hidden = this.tab !== 'dm';
    this.podSelect.hidden = !(this.tab === 'pod' && this.staff);
    if (this.tab === 'pod' && this.staff) {
      const pods = this.getPods();
      if (!this.staffPodId && pods.length) this.staffPodId = pods[0].id;
      this.podSelect.replaceChildren(...pods.map((p) => el('option', { value: p.id, text: p.name, selected: p.id === this.staffPodId })));
    }

    const key = this.currentKey();
    if (this.tab === 'announcements') {
      this.headTitle.textContent = 'Announcements';
      this.headSub.textContent = this.settings.announcementsOpenToAll ? 'Instructor updates · everyone can reply' : 'Instructor updates';
    } else if (this.tab === 'global') {
      this.headTitle.textContent = 'Everyone';
      this.headSub.textContent = 'Whole classroom';
    } else if (this.tab === 'pod') {
      const pod = this.getPods().find((p) => `pod:${p.id}` === key);
      this.headTitle.textContent = pod ? pod.name : 'My table';
      this.headSub.textContent = pod ? 'Only people at this table can read this' : '';
    } else {
      const peer = this.users.get(this.dmPeer);
      this.headTitle.textContent = peer?.displayName ?? 'Direct message';
      this.headSub.textContent = this.isOnline(this.dmPeer) ? 'Online' : 'Offline';
    }

    const blocked = this.blockedReason(key);
    this.notice.hidden = !blocked;
    this.notice.textContent = blocked || '';
    this.composer.hidden = Boolean(blocked);
    if (!key) {
      this.list.replaceChildren();
      this.moreBtn.hidden = true;
      return;
    }
    this.unread.delete(key);
    this.updateBadges();
    const th = this.thread(key);
    if (!th.loaded && !th.loading) this.loadInitial(key);
    this.renderMessages(key);
  }

  blockedReason(key) {
    if (!this.settings.chatEnabled && !this.staff) return 'Chat is turned off by the admin right now.';
    if (this.tab === 'pod' && !key) return 'Take a seat at a table to join its private chat.';
    if (this.tab === 'dm' && !this.settings.dmEnabled && !this.staff) return 'Direct messages are turned off.';
    if (this.tab === 'announcements' && !this.settings.announcementsOpenToAll && !this.staff) return 'Only the instructor can post announcements. You can still read them here.';
    return '';
  }

  renderMessages(key) {
    const th = this.thread(key);
    const atBottom = this.scroller.scrollHeight - this.scroller.scrollTop - this.scroller.clientHeight < 60;
    this.moreBtn.hidden = !th.loaded || !th.hasMore;
    let prev = null;
    const items = th.messages.map((m) => {
      const user = this.users.get(m.senderId);
      const mine = m.senderId === this.me.id;
      const grouped = prev && prev.senderId === m.senderId && m.createdAt - prev.createdAt < 3 * 60 * 1000;
      prev = m;
      const color = user ? userColor(user) : '#64748b';
      const staffMsg = user && STAFF.has(user.role);
      const tools = this.staff && !m.deleted && m.channel !== 'dm' ? el('span', { class: 'msg-tools' },
        m.channel !== 'pod' ? el('button', { type: 'button', class: 'link-btn', text: 'Pin to board', onclick: () => this.pin(m) }) : null,
        el('button', { type: 'button', class: 'link-btn danger', text: 'Remove', onclick: () => this.remove(m) })) : null;
      return el('li', { class: `msg${mine ? ' mine' : ''}${grouped ? ' grouped' : ''}${staffMsg && m.channel === 'announcements' ? ' announce' : ''}` },
        grouped ? el('span', { class: 'avatar-spacer' }) : el('button', {
          class: 'avatar-chip', type: 'button', style: { '--c': color }, text: initials(user?.displayName ?? '?'),
          'aria-label': user?.displayName ?? 'Unknown user', onclick: () => user && this.onUserClick(user.id),
        }),
        el('div', { class: 'msg-body' },
          grouped ? null : el('div', { class: 'msg-meta' },
            el('strong', { text: mine ? 'You' : (user?.displayName ?? 'Former member') }),
            staffMsg ? el('span', { class: 'role', text: user.role }) : null,
            el('time', { text: timeLabel(m.createdAt) })),
          el('p', { class: m.deleted ? 'deleted' : '', text: m.deleted ? 'Message removed by a moderator' : m.body }),
          tools));
    });
    if (!items.length && th.loaded) items.push(el('li', { class: 'empty', text: 'No messages yet. Say hi!' }));
    this.list.replaceChildren(...items);
    if (atBottom || th.justLoaded) {
      this.scroller.scrollTop = this.scroller.scrollHeight;
      th.justLoaded = false;
    }
  }

  renderPeople() {
    const q = this.search.value.trim().toLowerCase();
    const people = [...this.users.values()]
      .filter((u) => u.id !== this.me.id && (!q || u.displayName.toLowerCase().includes(q)))
      .sort((a, b) => (this.isOnline(b.id) - this.isOnline(a.id)) || a.displayName.localeCompare(b.displayName));
    this.peopleList.replaceChildren(...people.map((u) => {
      const n = this.unread.get(`dm:${u.id}`) || 0;
      return el('li', {},
        el('button', { type: 'button', class: 'person', onclick: () => { this.dmPeer = u.id; this.render(); } },
          el('span', { class: 'avatar-chip', style: { '--c': userColor(u) }, text: initials(u.displayName) }),
          el('span', { class: 'person-name' }, el('strong', { text: u.displayName }), el('small', { class: 'muted', text: u.title || u.role })),
          el('span', { class: `dot${this.isOnline(u.id) ? ' on' : ''}` }),
          n ? el('span', { class: 'badge', text: String(n) }) : null));
    }));
  }

  updateBadges() {
    const podKey = this.staff ? (this.staffPodId ? `pod:${this.staffPodId}` : null) : (this.getMySeat() ? `pod:${this.getMySeat().podId}` : null);
    const counts = {
      announcements: this.unread.get('announcements') || 0,
      global: this.unread.get('global') || 0,
      pod: podKey ? this.unread.get(podKey) || 0 : 0,
      dm: 0,
    };
    for (const [k, v] of this.unread) if (k.startsWith('dm:')) counts.dm += v;
    for (const [id, badge] of Object.entries(this.tabBadges)) {
      badge.hidden = !counts[id];
      badge.textContent = counts[id] > 99 ? '99+' : String(counts[id]);
    }
    const total = counts.announcements + counts.global + counts.pod + counts.dm;
    this.fabBadge.hidden = !total;
    this.fabBadge.textContent = total > 99 ? '99+' : String(total);
  }

  // ------------------------------------------------------------ data
  async loadInitial(key) {
    const th = this.thread(key);
    th.loading = true;
    try {
      const params = new URLSearchParams({ ...this.queryFor(key), limit: '50' });
      const { messages } = await api(`/api/chat/history?${params}`);
      const seen = new Set(messages.map((m) => m.id));
      th.messages = [...messages, ...th.messages.filter((m) => !seen.has(m.id))].sort((a, b) => a.id - b.id);
      th.hasMore = messages.length === 50;
      th.loaded = true;
      th.justLoaded = true;
    } catch (err) {
      if (err.code !== 'not_seated') toast(err.message, 'error');
    } finally {
      th.loading = false;
    }
    if (this.currentKey() === key && this.isOpen) this.renderMessages(key);
  }

  async loadOlder() {
    const key = this.currentKey();
    const th = key && this.thread(key);
    if (!th || !th.messages.length || th.loading) return;
    th.loading = true;
    const prevHeight = this.scroller.scrollHeight;
    try {
      const params = new URLSearchParams({ ...this.queryFor(key), limit: '50', before: String(th.messages[0].id) });
      const { messages } = await api(`/api/chat/history?${params}`);
      th.messages = [...messages, ...th.messages];
      th.hasMore = messages.length === 50;
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      th.loading = false;
    }
    this.renderMessages(key);
    this.scroller.scrollTop = this.scroller.scrollHeight - prevHeight;
  }

  async send() {
    const key = this.currentKey();
    const body = this.input.value.trim();
    if (!key || !body) return;
    this.sendBtn.disabled = true;
    this.typingStop();
    try {
      const { message } = await api('/api/chat/messages', { method: 'POST', body: { ...this.queryFor(key), body } });
      this.input.value = '';
      this.input.style.height = 'auto';
      this.onMessage(message);
      this.scroller.scrollTop = this.scroller.scrollHeight;
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      this.sendBtn.disabled = false;
      this.input.focus();
    }
  }

  onMessage(msg) {
    const key = this.keyFor(msg);
    const th = this.thread(key);
    if (th.messages.some((m) => m.id === msg.id)) return;
    th.messages.push(msg);
    const viewing = this.isOpen && this.currentKey() === key && !(this.tab === 'dm' && !this.dmPeer);
    if (!viewing && msg.senderId !== this.me.id) this.unread.set(key, (this.unread.get(key) || 0) + 1);
    if (viewing) this.renderMessages(key);
    else if (this.isOpen && this.tab === 'dm' && !this.dmPeer) this.renderPeople();
    this.updateBadges();
  }

  onDeleted(id) {
    for (const th of this.threads.values()) {
      const m = th.messages.find((x) => x.id === id);
      if (m) {
        m.deleted = true;
        m.body = '';
      }
    }
    const key = this.currentKey();
    if (this.isOpen && key) this.renderMessages(key);
  }

  onSeatChanged() {
    this.render();
  }

  /** Tells others we're typing (throttled), and clears after a pause. */
  typingPing() {
    const now = Date.now();
    if (!this.typingSince || now - this.typingSince > 2500) {
      this.typingSince = now;
      this.onTyping(true);
    }
    clearTimeout(this.typingTimer);
    this.typingTimer = setTimeout(() => this.typingStop(), 4000);
  }

  typingStop() {
    clearTimeout(this.typingTimer);
    if (this.typingSince) {
      this.typingSince = 0;
      this.onTyping(false);
    }
  }

  async pin(m) {
    try {
      await api(`/api/notices/from-message/${m.id}`, { method: 'POST' });
      toast('Pinned to the notice board', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async remove(m) {
    if (!confirm('Remove this message for everyone?')) return;
    try {
      await api(`/api/chat/messages/${m.id}`, { method: 'DELETE' });
    } catch (err) {
      toast(err.message, 'error');
    }
  }
}
