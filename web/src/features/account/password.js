import { api } from '../../shared/api.js';
import { el, modal, toast } from '../../shared/ui.js';

export function openPasswordDialog() {
  const cur = el('input', { class: 'input', type: 'password', autocomplete: 'current-password', maxlength: '128' });
  const next = el('input', { class: 'input', type: 'password', autocomplete: 'new-password', maxlength: '128' });
  const confirm = el('input', { class: 'input', type: 'password', autocomplete: 'new-password', maxlength: '128' });
  const err = el('p', { class: 'error-text', role: 'alert' });
  const form = el('form', { class: 'stack' },
    el('div', { class: 'field' }, el('label', { text: 'Current password' }), cur),
    el('div', { class: 'field' }, el('label', { text: 'New password (10+ chars, letters & numbers)' }), next),
    el('div', { class: 'field' }, el('label', { text: 'Confirm new password' }), confirm),
    err,
    el('button', { class: 'btn primary', type: 'submit', text: 'Update password' }));
  const dlg = modal('Change password', form);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    if (next.value !== confirm.value) {
      err.textContent = 'Passwords do not match.';
      return;
    }
    try {
      await api('/api/auth/change-password', { method: 'POST', body: { currentPassword: cur.value, newPassword: next.value } });
      toast('Password updated. Other sessions were signed out.', 'success');
      dlg.close();
    } catch (e2) {
      err.textContent = e2.message;
    }
  });
}
