import { api } from '../../shared/api.js';
import { el, modal, toast, timeLabel } from '../../shared/ui.js';

export function openCollaboration({ me, pods, onClose }) {
  const content = el('div', { class: 'stack collaboration-panel' });
  let tab = 'polls';
  let active = true;
  let loading = false;
  const canCreateGlobal = me.role === 'admin' || me.role === 'instructor';
  const ledPods = pods.filter((pod) => pod.leadUserId === me.id);
  const canCreatePoll = canCreateGlobal || ledPods.length > 0;
  const dialog = modal('Team tools', content, { wide: true, onClose: () => { active = false; onClose(); } });

  const load = async () => {
    if (!active || loading) return;
    loading = true;
    try {
      const [pollData, standupData] = await Promise.all([api('/api/polls'), api('/api/standups')]);
      if (active) render(pollData.polls, standupData.standups);
    } catch (error) {
      if (active && error.status !== 401) toast(error.message, 'error');
    } finally { loading = false; }
  };

  const pollForm = () => {
    if (!canCreatePoll) return null;
    const question = el('input', { class: 'input', maxlength: '200', required: true, placeholder: 'Poll question' });
    const options = el('textarea', { class: 'input', rows: '3', maxlength: '500', required: true, placeholder: 'One option per line (2–6)' });
    const podOptions = canCreateGlobal ? [el('option', { value: '', text: 'All teams' }), ...pods.map((pod) => el('option', { value: pod.id, text: pod.name }))]
      : ledPods.map((pod) => el('option', { value: pod.id, text: pod.name }));
    const pod = el('select', { class: 'input', 'aria-label': 'Poll audience' }, ...podOptions);
    const form = el('form', { class: 'panel-lite stack', onsubmit: async (event) => {
      event.preventDefault();
      const choices = options.value.split('\n').map((value) => value.trim()).filter(Boolean);
      try {
        await api('/api/polls', { method: 'POST', body: { question: question.value, options: choices, podId: Number(pod.value) || null } });
        toast('Poll published', 'success');
        await load();
      } catch (error) { toast(error.message, 'error'); }
    } }, el('h3', { text: 'Create poll' }), question, options,
    el('div', { class: 'row' }, pod, el('button', { class: 'btn primary', type: 'submit', text: 'Publish poll' })));
    return form;
  };

  const pollCard = (poll) => el('article', { class: 'panel-lite stack' },
    el('div', { class: 'row collaboration-title' }, el('strong', { text: poll.question }), el('span', { class: 'pill', text: poll.status })),
    ...poll.options.map((option, index) => {
      const count = poll.counts[index] ?? 0;
      const total = poll.counts.reduce((sum, value) => sum + value, 0);
      return el('button', { class: `poll-option${poll.myVote === index ? ' selected' : ''}`, type: 'button', disabled: poll.status !== 'open',
        onclick: async () => {
          try { await api(`/api/polls/${poll.id}/vote`, { method: 'POST', body: { optionIndex: index } }); await load(); }
          catch (error) { toast(error.message, 'error'); }
        } }, el('span', { text: option }), poll.myVote !== null || poll.status === 'closed' ? el('strong', { text: `${count} · ${total ? Math.round(count * 100 / total) : 0}%` }) : null);
    }),
    poll.canManage && poll.status === 'open' ? el('button', { class: 'btn small', type: 'button', text: 'Close poll', onclick: async () => {
      try { await api(`/api/polls/${poll.id}/close`, { method: 'POST' }); await load(); }
      catch (error) { toast(error.message, 'error'); }
    } }) : null);

  const standupForm = (mine) => {
    const textArea = (placeholder, value) => {
      const field = el('textarea', { class: 'input', rows: '2', maxlength: '800', placeholder });
      field.value = value;
      return field;
    };
    const yesterday = textArea('What did you work on yesterday?', mine?.yesterday ?? '');
    const today = textArea('What will you focus on today?', mine?.today ?? '');
    const blockers = textArea('Any blockers? (optional)', mine?.blockers ?? '');
    return el('form', { class: 'panel-lite stack', onsubmit: async (event) => {
      event.preventDefault();
      try {
        await api('/api/standups/me', { method: 'PUT', body: { yesterday: yesterday.value, today: today.value, blockers: blockers.value } });
        toast('Stand-up saved for your team', 'success');
        await load();
      } catch (error) { toast(error.message, 'error'); }
    } }, el('h3', { text: 'Your daily stand-up' }), yesterday, today, blockers,
    el('button', { class: 'btn primary', type: 'submit', text: 'Save stand-up' }));
  };

  function render(polls, standups) {
    const tabs = el('div', { class: 'tabs inline', role: 'tablist' }, ...[['polls', 'Polls'], ['standups', 'Stand-up']].map(([key, title]) => el('button', {
      class: 'tab', type: 'button', role: 'tab', 'aria-selected': String(tab === key), text: title,
      onclick: () => { tab = key; render(polls, standups); },
    })));
    const contentNodes = tab === 'polls'
      ? [pollForm(), ...(polls.length ? polls.map(pollCard) : [el('p', { class: 'muted', text: 'No polls for your teams yet.' })])]
      : [standupForm(standups.find((entry) => String(entry.userId) === String(me.id))), ...(standups.length
        ? standups.map((entry) => el('article', { class: 'standup-row' }, el('strong', { text: entry.displayName }),
          el('small', { class: 'muted', text: timeLabel(entry.updatedAt) }),
          el('p', {}, el('b', { text: 'Yesterday: ' }), entry.yesterday || '—'),
          el('p', {}, el('b', { text: 'Today: ' }), entry.today || '—'),
          entry.blockers ? el('p', {}, el('b', { text: 'Blockers: ' }), entry.blockers) : null))
        : [el('p', { class: 'muted', text: 'No team stand-ups submitted today.' })])];
    content.replaceChildren(tabs, ...contentNodes.filter(Boolean));
  }

  load();
  return { refresh: load, close: () => dialog.close() };
}