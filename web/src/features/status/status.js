import { api } from '../../shared/api.js';
import { el, modal, toast } from '../../shared/ui.js';
import { STATUSES } from '../../shared/constants.js';

/** Status picker: dev-friendly presets plus an optional custom note. */
export function openStatusPicker({ user, onSaved }) {
  let chosen = user.status in STATUSES ? user.status : 'available';
  const note = el('input', { class: 'input', maxlength: '60', placeholder: 'Optional note, e.g. "fixing flaky test"', value: user.statusText || '' });
  const grid = el('div', { class: 'status-grid', role: 'radiogroup', 'aria-label': 'Status' });
  const paint = () => grid.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.status === chosen)));
  for (const [key, s] of Object.entries(STATUSES)) {
    grid.append(el('button', {
      type: 'button', role: 'radio', class: 'status-option', dataset: { status: key }, style: { '--c': s.color },
      onclick: () => { chosen = key; paint(); },
    }, el('span', { class: 'dot', style: { background: s.color } }), el('strong', { text: s.label }), el('small', { class: 'muted', text: s.hint })));
  }
  paint();
  const save = el('button', { class: 'btn primary', type: 'submit', text: 'Update status' });
  const form = el('form', { class: 'stack' }, grid, el('div', { class: 'field' }, el('label', { text: 'Note' }), note),
    el('p', { class: 'muted small', text: 'On a break or lunch walks you to the lounge; Out of office walks you out of the gate.' }), save);
  const dlg = modal('Set your status', form, { wide: true });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    save.disabled = true;
    try {
      const { user: updated } = await api('/api/me/status', { method: 'PUT', body: { status: chosen, statusText: note.value } });
      onSaved(updated);
      dlg.close();
    } catch (err) {
      toast(err.message, 'error');
      save.disabled = false;
    }
  });
}
