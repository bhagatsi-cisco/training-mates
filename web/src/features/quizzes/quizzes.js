import { api } from '../../shared/api.js';
import { el, modal, toast, timeLabel } from '../../shared/ui.js';

const STAFF = new Set(['admin', 'instructor']);
const statusLabel = { draft: 'Draft', live: 'Live', closed: 'Closed' };

/** Team-scoped quiz authoring, answering, scoring and closed-quiz leaderboards. */
export function openQuizzes({ me, pods }) {
  const managedPods = STAFF.has(me.role) ? pods : pods.filter((p) => p.leadUserId === me.id);
  const canCreate = STAFF.has(me.role) || managedPods.length > 0;
  const list = el('div', { class: 'quiz-list stack' });
  const formHost = el('div');
  const body = el('div', { class: 'quiz-shell stack' }, formHost, list);
  const dlg = modal('Team quizzes', body, { wide: true });

  const renderCreateForm = () => {
    if (!canCreate) return;
    const title = el('input', { class: 'input', maxlength: '120', placeholder: 'Quiz title', required: true });
    const description = el('textarea', { class: 'input', rows: '2', maxlength: '500', placeholder: 'What is this quiz about?' });
    const pod = el('select', { class: 'input' },
      ...[el('option', { value: '', text: STAFF.has(me.role) ? 'All teams' : 'Choose team' }),
        ...managedPods.map((p) => el('option', { value: p.id, text: p.name }))]);
    if (!STAFF.has(me.role) && managedPods.length) pod.value = String(managedPods[0].id);

    const questions = [];
    const questionsHost = el('div', { class: 'quiz-question-editor stack' });
    const addQuestion = () => {
      if (questions.length >= 20) return toast('A quiz can have at most 20 questions.', 'info');
      const prompt = el('textarea', { class: 'input', rows: '2', maxlength: '280', placeholder: `Question ${questions.length + 1}`, required: true });
      const choices = Array.from({ length: 4 }, (_, i) => el('input', { class: 'input', maxlength: '160', placeholder: `Choice ${String.fromCharCode(65 + i)}`, required: true }));
      const correct = el('select', { class: 'input', 'aria-label': 'Correct choice' },
        ...choices.map((_, i) => el('option', { value: i, text: `Correct: ${String.fromCharCode(65 + i)}` })));
      const card = el('section', { class: 'quiz-question-editor-card panel-lite stack' },
        el('div', { class: 'row quiz-q-head' }, el('strong', { text: `Question ${questions.length + 1}` }),
          el('button', { class: 'icon-btn', type: 'button', title: 'Remove question', 'aria-label': 'Remove question', text: '\u2715', onclick: () => { const i = questions.findIndex((q) => q.card === card); if (i >= 0) questions.splice(i, 1); card.remove(); } })),
        prompt,
        el('div', { class: 'quiz-choice-grid' }, ...choices),
        correct);
      questions.push({ card, prompt, choices, correct });
      questionsHost.append(card);
    };
    addQuestion();

    const form = el('form', { class: 'panel stack quiz-create' },
      el('h3', { text: 'Create a quiz' }),
      title, description,
      el('div', { class: 'row quiz-create-meta' }, pod,
        el('button', { class: 'btn small', type: 'button', text: 'Add question', onclick: addQuestion }),
        el('button', { class: 'btn primary', type: 'submit', text: 'Save draft' })),
      questionsHost);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const items = questions.map((q) => ({
        prompt: q.prompt.value,
        choices: q.choices.map((c) => c.value),
        correctOption: Number(q.correct.value),
        points: 10,
      }));
      try {
        await api('/api/quizzes', { method: 'POST', body: {
          title: title.value,
          description: description.value,
          podId: Number(pod.value) || null,
          questions: items,
        } });
        toast('Quiz saved as a draft', 'success');
        await loadList();
      } catch (err) {
        toast(err.message, 'error');
      }
    });
    formHost.replaceChildren(form);
  };

  const openQuiz = async (id) => {
    const detailHost = el('div', { class: 'quiz-detail stack' });
    const detailDialog = modal('Quiz', detailHost, { wide: true });
    async function renderDetail() {
      try {
        const detail = await api(`/api/quizzes/${id}`);
        const qz = detail.quiz;
        const controls = [];
        if (qz.status === 'closed') {
          controls.push(el('button', { class: 'btn', type: 'button', text: 'Team leaderboard', onclick: async () => {
            try {
              const { leaderboard } = await api(`/api/quizzes/${id}/leaderboard`);
              detailHost.replaceChildren(el('h3', { text: 'Team leaderboard' }),
                ...(leaderboard.length ? leaderboard.map((r, i) => el('div', { class: 'quiz-rank' },
                  el('strong', { text: `#${i + 1} ${r.teamName}` }),
                  el('span', { text: `${r.score} points · ${r.participants} participants` })))
                  : [el('p', { class: 'muted', text: 'No answers were submitted.' })]),
                el('button', { class: 'btn small', type: 'button', text: 'Back to quiz', onclick: renderDetail }));
            } catch (err) { toast(err.message, 'error'); }
          } }));
        }
        detailHost.replaceChildren(
          el('div', { class: 'quiz-detail-head' },
            el('span', { class: `pill quiz-status ${qz.status}`, text: statusLabel[qz.status] }),
            el('small', { class: 'muted', text: qz.description || 'Team challenge' })),
          ...detail.questions.map((q) => {
            const group = `quiz-${id}-question-${q.id}`;
            const options = q.choices.map((choice, i) => el('label', { class: 'quiz-answer-option' },
              el('input', { type: 'radio', name: group, value: i, checked: q.selectedOption === i, disabled: q.answered || qz.status !== 'live' }),
              el('span', { text: choice })));
            const submit = qz.status === 'live' && !q.answered ? el('button', { class: 'btn primary small', type: 'button', text: 'Submit answer', onclick: async () => {
              const selected = detailHost.querySelector(`input[name="${group}"]:checked`);
              if (!selected) return toast('Choose an answer first.', 'info');
              try {
                await api(`/api/quizzes/${id}/answers`, { method: 'POST', body: { questionId: q.id, option: Number(selected.value) } });
                toast('Answer recorded', 'success');
                await renderDetail();
              } catch (err) { toast(err.message, 'error'); }
            } }) : null;
            return el('section', { class: 'quiz-question panel-lite stack' },
              el('div', { class: 'quiz-question-prompt' }, el('span', { class: 'muted', text: `Question ${q.ordinal + 1} · ${q.points} points` }), el('strong', { text: q.prompt })),
              el('div', { class: 'quiz-answer-list' }, ...options),
              q.answered && qz.status === 'closed' ? el('p', { class: q.correct ? 'quiz-correct' : 'quiz-incorrect', text: q.correct ? `Correct · ${q.pointsAwarded} points` : 'Not quite · 0 points' }) : null,
              q.answered && qz.status === 'live' ? el('small', { class: 'muted', text: 'Answer recorded · results appear when the quiz closes.' }) : null,
              submit);
          }),
          ...controls);
      } catch (err) {
        toast(err.message, 'error');
        detailDialog.close();
      }
    }
    await renderDetail();
  };

  async function loadList() {
    try {
      const { quizzes } = await api('/api/quizzes');
      list.replaceChildren(...(quizzes.length ? quizzes.map((qz) => {
        const podName = pods.find((p) => p.id === qz.podId)?.name ?? 'All teams';
        const canManage = STAFF.has(me.role) || managedPods.some((p) => p.id === qz.podId);
        const actions = [el('button', { class: 'btn small', type: 'button', text: qz.status === 'closed' ? 'Results' : 'Open', onclick: () => openQuiz(qz.id) })];
        if (canManage && qz.status === 'draft') actions.push(el('button', { class: 'btn small primary', type: 'button', text: 'Publish', onclick: async () => {
          try { await api(`/api/quizzes/${qz.id}/publish`, { method: 'POST' }); toast('Quiz is live', 'success'); await loadList(); }
          catch (err) { toast(err.message, 'error'); }
        } }));
        if (canManage && qz.status === 'live') actions.push(el('button', { class: 'btn small danger', type: 'button', text: 'Close', onclick: async () => {
          try { await api(`/api/quizzes/${qz.id}/close`, { method: 'POST' }); toast('Quiz closed', 'success'); await loadList(); }
          catch (err) { toast(err.message, 'error'); }
        } }));
        return el('article', { class: 'quiz-list-card' },
          el('div', {}, el('strong', { text: qz.title }), el('small', { class: 'muted', text: `${podName} · ${qz.questionCount} questions · ${timeLabel(qz.createdAt)}` })),
          el('div', { class: 'row' }, el('span', { class: `pill quiz-status ${qz.status}`, text: statusLabel[qz.status] }), ...actions));
      }) : [el('p', { class: 'muted', text: 'No quizzes yet.' })]));
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  renderCreateForm();
  loadList();
  return { refresh: loadList };
}
