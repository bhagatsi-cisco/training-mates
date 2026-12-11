import { api } from '../../shared/api.js';
import { el, modal, toast } from '../../shared/ui.js';

const FOCUS_MINUTES = 25;
const SANDBOX_NOTE = 'Sandbox terminal: output is simulated in your browser. Nothing runs on a server.';

const SUITE = ['auth: rejects bad passwords', 'chat: table messages stay private', 'tasks: assignee updates status',
  'seats: no double booking', 'presence: walking checks collisions', 'quizzes: scores after close'];

/** Scripted command output: [delayMs, text] pairs played back line by line. */
function script(command, me) {
  const now = new Date();
  switch (command) {
    case 'help':
      return [[0, 'Commands: npm test, npm run build, git status, git log, deploy staging, whoami, date, standup, clear']];
    case 'npm test':
      return [[0, '> node --test'], ...SUITE.map((name, i) => [260 + i * 220, `\u2714 ${name}`]), [300, `tests ${SUITE.length} \u00b7 pass ${SUITE.length} \u00b7 fail 0`]];
    case 'npm run build':
      return [[0, '> vite build'], [400, 'transforming modules...'], [700, '\u2713 46 modules transformed'], [500, 'dist/classroom.js  142 kB  gzip 46 kB'], [300, '\u2713 built in 0.8s']];
    case 'git status':
      return [[0, 'On branch feature/team-dashboard'], [80, 'Your branch is up to date with origin.'], [80, 'Changes not staged for commit:'], [60, '  modified:   src/dashboard/widgets.js'], [60, '  modified:   src/dashboard/widgets.test.js']];
    case 'git log':
      return [[0, 'a41c9e2 feat: team dashboard widgets'], [60, '9be20d1 fix: debounce search input'], [60, '3f07aa8 test: cover empty states'], [60, '18c4b52 chore: bump dependencies']];
    case 'deploy staging':
      return [[0, 'Pipeline #2481 started for feature/team-dashboard'], [600, '\u2714 lint'], [700, '\u2714 unit tests'], [900, '\u2714 build image'], [800, '\u2714 deploy to staging'], [500, '\u2714 smoke checks'], [300, 'Staging is ready (simulated).']];
    case 'whoami':
      return [[0, me.displayName]];
    case 'date':
      return [[0, now.toString()]];
    default:
      return null;
  }
}

let focus = { endsAt: 0, timer: null, setStatus: false };

export function focusRemainingMs() {
  return Math.max(0, focus.endsAt - Date.now());
}

/**
 * Personal laptop: sandbox terminal, focus timer and private notes.
 * `onScreen(lines)` mirrors terminal output onto the 3D laptop; `onCommand(name)` handles in-app shortcuts.
 */
export function openLaptop({ me, onScreen, onCommand, onSelfUpdated, onFocusTick }) {
  const tabs = ['Terminal', 'Focus timer', 'Notes'];
  let tab = 'Terminal';
  const body = el('div', { class: 'laptop' });
  const nav = el('nav', { class: 'laptop-tabs', role: 'tablist' });
  const pane = el('div', { class: 'laptop-pane' });
  body.append(nav, pane);
  let closed = false;
  const dialog = modal('My laptop', body, { wide: true, onClose: () => { closed = true; } });

  // ---------------------------------------------------------------- terminal
  const output = el('ol', { class: 'term-output', 'aria-live': 'polite' });
  const lines = [];
  const print = (text, kind = '') => {
    lines.push(text);
    output.append(el('li', { class: kind, text }));
    output.scrollTop = output.scrollHeight;
    onScreen?.(lines.slice(-12));
  };
  let busy = false;
  const run = async (raw) => {
    const command = raw.trim().replace(/\s+/g, ' ').toLowerCase();
    if (!command) return;
    print(`$ ${raw.trim()}`, 'cmd');
    if (command === 'clear') {
      output.replaceChildren();
      lines.length = 0;
      onScreen?.([]);
      return;
    }
    if (command === 'standup') {
      print('Opening Team tools...');
      onCommand?.('standup');
      return;
    }
    const steps = script(command, me);
    if (!steps) {
      print(`command not found: ${command} (try "help")`, 'err');
      return;
    }
    busy = true;
    for (const [delay, text] of steps) {
      await new Promise((resolve) => setTimeout(resolve, delay));
      if (closed) break;
      print(text, /fail [1-9]|error/i.test(text) ? 'err' : /\u2714|\u2713|ready/.test(text) ? 'ok' : '');
    }
    busy = false;
  };
  const input = el('input', { class: 'term-input', type: 'text', maxlength: 120, 'aria-label': 'Terminal command', placeholder: 'type a command, e.g. npm test', autocomplete: 'off', spellcheck: 'false' });
  const terminalForm = el('form', { class: 'term-prompt', onsubmit: (event) => {
    event.preventDefault();
    if (busy) return;
    const value = input.value;
    input.value = '';
    run(value);
  } }, el('span', { class: 'term-ps1', text: '$' }), input);
  const quick = el('div', { class: 'row' }, ...['npm test', 'npm run build', 'git status', 'deploy staging'].map((command) =>
    el('button', { class: 'btn small', type: 'button', text: command, onclick: () => { if (!busy) run(command); } })));
  print(SANDBOX_NOTE, 'muted');
  const terminal = el('div', { class: 'stack' }, quick, el('div', { class: 'term' }, output, terminalForm));

  // ---------------------------------------------------------------- focus timer
  const clock = el('div', { class: 'focus-clock' });
  const statusToggle = el('input', { type: 'checkbox', checked: true });
  const startBtn = el('button', { class: 'btn primary', type: 'button' });
  const resetBtn = el('button', { class: 'btn', type: 'button', text: 'Reset' });
  const setStatus = async (status, statusText) => {
    try {
      const { user } = await api('/api/me/status', { method: 'PUT', body: { status, statusText } });
      onSelfUpdated?.(user);
    } catch (error) {
      toast(error.message, 'error');
    }
  };
  const renderFocus = () => {
    const left = focusRemainingMs() || FOCUS_MINUTES * 60_000;
    const minutes = Math.floor(left / 60_000);
    const seconds = Math.floor((left % 60_000) / 1000);
    clock.textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    startBtn.textContent = focus.endsAt ? 'Stop focus' : `Start ${FOCUS_MINUTES}-minute focus`;
  };
  const finish = (completed) => {
    clearInterval(focus.timer);
    if (focus.setStatus) setStatus('available', '');
    focus = { endsAt: 0, timer: null, setStatus: false };
    onFocusTick?.(0);
    if (completed) toast('Focus session complete. Time for a short break!', 'success', 6000);
    if (!closed) renderFocus();
  };
  startBtn.addEventListener('click', () => {
    if (focus.endsAt) return finish(false);
    focus = { endsAt: Date.now() + FOCUS_MINUTES * 60_000, timer: null, setStatus: statusToggle.checked };
    if (focus.setStatus) setStatus('focus', 'Focus session');
    focus.timer = setInterval(() => {
      onFocusTick?.(focusRemainingMs());
      if (!closed) renderFocus();
      if (!focusRemainingMs()) finish(true);
    }, 1000);
    renderFocus();
  });
  resetBtn.addEventListener('click', () => { if (focus.endsAt) finish(false); else renderFocus(); });
  renderFocus();
  const focusPane = el('div', { class: 'stack focus-pane' }, clock,
    el('label', { class: 'switch' }, statusToggle, el('span', { class: 'track' }), 'Set my status to Deep work while focusing'),
    el('div', { class: 'row' }, startBtn, resetBtn),
    el('p', { class: 'muted', text: 'The timer keeps running if you close the laptop; the side-bar icon shows the time left.' }));

  // ---------------------------------------------------------------- notes
  const key = `tm-notes-${me.id}`;
  const notes = el('textarea', { class: 'input notes', rows: '12', maxlength: '5000', 'aria-label': 'My notes', placeholder: 'Private notes, saved only in this browser.' });
  notes.value = localStorage.getItem(key) ?? '';
  const saved = el('small', { class: 'muted', text: 'Saved in this browser only' });
  let saveTimer = null;
  notes.addEventListener('input', () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { localStorage.setItem(key, notes.value); saved.textContent = 'Saved'; }, 400);
  });
  const notesPane = el('div', { class: 'stack' }, notes, saved);

  const panes = { Terminal: terminal, 'Focus timer': focusPane, Notes: notesPane };
  const render = () => {
    nav.replaceChildren(...tabs.map((name) => el('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': String(tab === name), text: name,
      onclick: () => { tab = name; render(); } })));
    pane.replaceChildren(panes[tab]);
    if (tab === 'Terminal') input.focus();
  };
  render();
  return dialog;
}
