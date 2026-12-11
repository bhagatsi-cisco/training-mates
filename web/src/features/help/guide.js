import { el } from '../../shared/ui.js';
import { api } from '../../shared/api.js';

export function helpTopic(question) {
  const text = question.toLowerCase();
  if (/password|credential|security|backend|server|database|secret|audit/.test(text)) return null;
  const rules = [
    ['greet', /handshake|shake hands|wave|greet/], ['laptop', /laptop|terminal|run tests|build|focus timer|notes/],
    ['walk', /walk|arrow|move around|keyboard/],
    ['avatar', /\b(character|avatar|outfit|hair|beard|clothes)\b/], ['screen', /screen|presentation/],
    ['game', /game|chess/], ['commons', /coffee|water|snack|massage|common/], ['team', /team|pod|globe/],
    ['seat', /seat|chair|sit|table|move/], ['quiz', /quiz|question/], ['chat', /chat|message|direct/],
    ['status', /status|available|break|lunch/], ['notice', /notice|announcement/],
    ['task', /task|work/], ['camera', /rotation|rotate|view|camera|fpp|tpp/],
  ];
  return rules.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

export function answerHelp(question, { role, settings }) {
  if (/password|credential|security|backend|server|database|secret|audit/i.test(question)) return 'I can help with classroom features, not private account or system information.';
  const answers = {
    greet: 'Walk close to someone (or look at them). A panel appears with Handshake, Wave, Message and Profile. Both of you see the animation.',
    laptop: 'Click the laptop icon on the right side bar, or click your own laptop on the desk, to open Terminal, Focus timer and Notes.',
    walk: 'Use the arrow keys or the arrow pad on the left. The mouse or trackpad turns your view; arrows move relative to where you look.',
    avatar: 'Open your user menu and choose Customise character, or edit your character on My profile.',
    seat: settings.seatChangeEnabled ? 'Click an empty chair to sit. If you have a chair, click a free slot to move it to another table.' : 'Seat changes are currently unavailable.',
    screen: 'Choose a screen from Places, or click a screen, to walk there without moving your chair.',
    game: 'Open Games to start or join a chess game, or view a game as a spectator.',
    commons: 'Choose Common area from Places, then move near a station and select it from Stations.',
    team: 'Click a table globe or choose Teams to view team members and available task summaries.',
    quiz: settings.quizzesEnabled ? (role === 'student' ? 'Open Quizzes to find published quizzes for your team and answer their questions.' : 'Open Quizzes to create, publish and close quizzes.') : 'Quizzes are currently unavailable.',
    chat: settings.chatEnabled ? 'Open Chat for announcements, everyone, your table and direct messages.' : 'Chat is currently unavailable.',
    status: 'Open the profile icon at the top right and choose your status to set availability and a short note.',
    notice: 'Open Notices to read announcements and updates.',
    task: 'Open Tasks to see assignments and update tasks assigned to you.',
    camera: 'Use the left side bar: FPP sees from your eyes, TPP from just behind your head, Orbit is a free view. 360 rotation is in the profile menu and stays off unless you turn it on.',
  };
  return answers[helpTopic(question)] ?? 'Ask about walking, greetings, your laptop, seats, characters, screens, teams, quizzes, chat, status, notices, tasks or camera views.';
}

const PET_TIPS = [
  'Hi! I am Mate, your office guide. Ask me anything.',
  'Tip: arrow keys walk, the mouse turns your view.',
  'Tip: walk up to someone to wave or shake hands.',
  'Tip: grab a coffee in the common area.',
  'Tip: open your laptop from the right side bar.',
];

function buildPet(extraClass = '') {
  const eyes = [0, 1].map(() => el('span', { class: 'pet-eye' }, el('span', { class: 'pet-pupil' })));
  return el('span', { class: `pet ${extraClass}`, 'aria-hidden': 'true' },
    el('span', { class: 'pet-antenna' }, el('span', { class: 'pet-bulb' })),
    el('span', { class: 'pet-body' },
      el('span', { class: 'pet-face' }, ...eyes, el('span', { class: 'pet-mouth' })),
      el('span', { class: 'pet-cheek left' }), el('span', { class: 'pet-cheek right' })),
    el('span', { class: 'pet-shadow' }));
}

export function createHelpGuide({ role, getSettings }) {
  const list = el('ol', { class: 'help-messages', 'aria-live': 'polite' });
  const input = el('input', { class: 'input', type: 'text', maxlength: 300, placeholder: 'Ask Mate about the office', 'aria-label': 'Ask the app guide' });
  const panel = el('aside', { class: 'help-panel glass', 'aria-label': 'App guide', hidden: true });
  const pet = buildPet();
  const toggle = el('button', { class: 'help-pet', type: 'button', 'aria-label': 'Open Mate, the app guide', 'aria-expanded': 'false', title: 'Mate - app guide' }, pet);
  const tip = el('div', { class: 'pet-tip', role: 'status', hidden: true });
  const aiInput = el('input', { type: 'checkbox' });
  const aiChoice = el('label', { class: 'help-ai', hidden: true }, aiInput, ' Use external AI for this answer (shares this question and matched help excerpts)');
  let capabilitiesLoaded = false;
  let tipTimer = null;
  const showTip = (text, ms = 5500) => {
    if (!panel.hidden) return;
    tip.textContent = text;
    tip.hidden = false;
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => { tip.hidden = true; }, ms);
  };
  setTimeout(() => showTip(PET_TIPS[0]), 2500);
  let tipIndex = 1;
  setInterval(() => { showTip(PET_TIPS[tipIndex]); tipIndex = (tipIndex % (PET_TIPS.length - 1)) + 1; }, 60_000);

  let lookQueued = false;
  window.addEventListener('pointermove', (event) => {
    if (lookQueued) return;
    lookQueued = true;
    requestAnimationFrame(() => {
      lookQueued = false;
      const rect = toggle.getBoundingClientRect();
      const dx = event.clientX - (rect.left + rect.width / 2);
      const dy = event.clientY - (rect.top + rect.height / 2);
      const length = Math.hypot(dx, dy) || 1;
      const reach = Math.min(1, length / 300);
      pet.style.setProperty('--ex', `${(dx / length) * 3 * reach}px`);
      pet.style.setProperty('--ey', `${(dy / length) * 3 * reach}px`);
    });
  });

  const setOpen = (open) => {
    panel.hidden = !open;
    tip.hidden = true;
    pet.classList.toggle('happy', open);
    toggle.setAttribute('aria-expanded', String(open));
    if (open) {
      input.focus();
      if (!list.children.length) list.append(el('li', { text: 'Hi! I\u2019m Mate. Ask me how to walk around, sit, chat, play chess, use your laptop or grab a coffee.' }));
      if (!capabilitiesLoaded) api('/api/help/capabilities').then(({ externalModelEnabled }) => { aiChoice.hidden = !externalModelEnabled; capabilitiesLoaded = true; }).catch(() => {});
    }
    else toggle.focus();
  };
  toggle.addEventListener('click', () => setOpen(panel.hidden));
  tip.addEventListener('click', () => setOpen(true));
  const form = el('form', { class: 'help-composer', onsubmit: async (event) => {
    event.preventDefault();
    const question = input.value.trim();
    if (!question) return;
    pet.classList.add('thinking');
    const answerItem = el('li', { text: 'Searching approved help articles...' });
    list.append(el('li', { class: 'help-question', text: question }), answerItem);
    input.value = '';
    list.scrollTop = list.scrollHeight;
    try {
      const { answer, sources, mode } = await api('/api/help/respond', {
        method: 'POST', body: { question, useExternalModel: aiInput.checked },
      });
      answerItem.textContent = mode === 'generated' ? `AI answer: ${answer}` : answer;
      if (sources.length) {
        list.append(el('li', { class: 'help-sources', text: `Sources: ${sources.map((source, index) => `[S${index + 1}] ${source.title} - ${source.section}`).join('; ')}` }));
      }
    } catch {
      answerItem.textContent = answerHelp(question, { role, settings: getSettings() });
    }
    list.scrollTop = list.scrollHeight;
    setTimeout(() => pet.classList.remove('thinking'), 700);
  } }, input, el('button', { class: 'btn primary', type: 'submit', text: 'Send' }));
  panel.append(el('header', {}, el('div', { class: 'help-title' }, buildPet('mini'), el('div', {}, el('h2', { text: 'Mate' }), el('small', { class: 'muted', text: 'Your office guide' }))),
    el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close app guide', text: '\u2715', onclick: () => setOpen(false) })),
  list, aiChoice, form);
  document.body.append(toggle, tip, panel);
}