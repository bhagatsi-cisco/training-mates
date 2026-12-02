import { api } from '../lib/api.js';
import { el, modal, toast } from '../lib/ui.js';
import { SKIN, HAIR, SHIRT, HAIR_STYLES, hex } from './scene/util.js';

/** Avatar customisation modal with live preview on the user's 3D avatar. */
export function openAvatarEditor({ user, onPreview, onSaved }) {
  const original = { ...user.avatar };
  const look = { ...user.avatar };
  let saved = false;

  const swatches = (key, palette) => {
    const row = el('div', { class: 'swatches', role: 'radiogroup', 'aria-label': key });
    const paint = () => row.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-checked', String(i === look[key])));
    palette.forEach((c, i) => row.append(el('button', {
      type: 'button', role: 'radio', class: 'swatch', style: { '--c': hex(c) }, 'aria-label': `${key} ${i + 1}`,
      onclick: () => { look[key] = i; paint(); onPreview({ ...look }); },
    })));
    paint();
    return row;
  };

  const styleSelect = el('select', { class: 'input', onchange: (e) => { look.hairStyle = Number(e.target.value); onPreview({ ...look }); } },
    ...HAIR_STYLES.map((s, i) => el('option', { value: i, text: s, selected: i === look.hairStyle })));

  const toggle = (key, label) => {
    const input = el('input', { type: 'checkbox', checked: look[key], onchange: (e) => { look[key] = e.target.checked; onPreview({ ...look }); } });
    return el('label', { class: 'switch' }, input, el('span', { class: 'track' }), label);
  };

  const saveBtn = el('button', { class: 'btn primary', type: 'button', text: 'Save look' });
  const body = el('div', { class: 'stack' },
    el('p', { class: 'muted', text: 'Changes preview live on your avatar in the classroom.' }),
    el('span', { class: 'label-text', text: 'Skin tone' }), swatches('skin', SKIN),
    el('span', { class: 'label-text', text: 'Hair colour' }), swatches('hair', HAIR),
    el('span', { class: 'label-text', text: 'Shirt' }), swatches('shirt', SHIRT),
    el('div', { class: 'field' }, el('label', { text: 'Hair style' }), styleSelect),
    el('div', { class: 'row' }, toggle('glasses', 'Glasses'), toggle('headphones', 'Headphones')),
    saveBtn);

  const dlg = modal('Customise your avatar', body, {
    onClose: () => { if (!saved) onPreview(original); },
  });

  saveBtn.addEventListener('click', async () => {
    saveBtn.disabled = true;
    try {
      const { user: updated } = await api('/api/me/avatar', { method: 'PUT', body: look });
      saved = true;
      onSaved(updated);
      toast('Looking sharp!', 'success');
      dlg.close();
    } catch (err) {
      toast(err.message, 'error');
      saveBtn.disabled = false;
    }
  });
}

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
    if (next.value !== confirm.value) { err.textContent = 'Passwords do not match.'; return; }
    try {
      await api('/api/auth/change-password', { method: 'POST', body: { currentPassword: cur.value, newPassword: next.value } });
      toast('Password updated. Other sessions were signed out.', 'success');
      dlg.close();
    } catch (e2) {
      err.textContent = e2.message;
    }
  });
}
