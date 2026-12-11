import { api } from '../../shared/api.js';
import { el, modal, toast } from '../../shared/ui.js';
import { SKIN, HAIR, SHIRT, PANTS, SHOES, HAIR_STYLES, OUTFITS, hex } from '../../shared/constants.js';

/**
 * Character appearance controls. Mutates `look` and calls `onChange(look)` on every edit.
 * Reused by onboarding, the profile page and the in-classroom editor.
 */
export function appearanceForm(look, onChange) {
  const emit = () => onChange({ ...look });
  const root = el('div', { class: 'appearance stack' });

  const swatches = (key, palette, label) => {
    const row = el('div', { class: 'swatches', role: 'radiogroup', 'aria-label': label });
    const paint = () => row.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-checked', String(i === look[key])));
    palette.forEach((c, i) => row.append(el('button', {
      type: 'button', role: 'radio', class: 'swatch', style: { '--c': hex(c) }, 'aria-label': `${label} ${i + 1}`,
      onclick: () => { look[key] = i; paint(); emit(); },
    })));
    paint();
    return el('div', { class: 'field' }, el('span', { class: 'label-text', text: label }), row);
  };

  const hairStyle = el('select', { class: 'input', 'aria-label': 'Hair style', onchange: (e) => { look.hairStyle = Number(e.target.value); emit(); } });
  const paintStyles = () => hairStyle.replaceChildren(...HAIR_STYLES[look.body].map((s, i) => el('option', { value: i, text: s, selected: i === look.hairStyle })));
  paintStyles();

  const outfit = el('select', { class: 'input', 'aria-label': 'Outfit', onchange: (e) => { look.outfit = Number(e.target.value); emit(); } },
    ...OUTFITS.map((s, i) => el('option', { value: i, text: s, selected: i === look.outfit })));
  const fit = el('select', { class: 'input', 'aria-label': 'Body fit', onchange: (e) => { look.fit = Number(e.target.value); emit(); } },
    ...['Slim', 'Regular', 'Broad'].map((name, i) => el('option', { value: i, text: name, selected: i === look.fit })));

  const toggle = (key, label) => el('label', { class: 'switch' },
    el('input', { type: 'checkbox', checked: look[key], onchange: (e) => { look[key] = e.target.checked; emit(); } }),
    el('span', { class: 'track' }), label);
  const beard = toggle('beard', 'Beard');
  beard.hidden = look.body !== 'male';

  const bodyBtns = ['male', 'female'].map((b) => el('button', {
    type: 'button', class: 'body-choice', 'aria-pressed': String(look.body === b),
    onclick: () => {
      look.body = b;
      if (b === 'female') {
        look.beard = false;
        beard.querySelector('input').checked = false;
      }
      bodyBtns.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.body === b)));
      beard.hidden = b !== 'male';
      paintStyles();
      emit();
    },
    dataset: { body: b },
  }, el('span', { class: 'body-icon', text: b === 'male' ? '\u2642' : '\u2640' }), b === 'male' ? 'Male' : 'Female'));

  root.append(
    el('div', { class: 'field' }, el('span', { class: 'label-text', text: 'Character' }), el('div', { class: 'row body-row' }, ...bodyBtns)),
    swatches('skin', SKIN, 'Skin tone'),
    swatches('hair', HAIR, 'Hair colour'),
    el('div', { class: 'row two' },
      el('div', { class: 'field' }, el('span', { class: 'label-text', text: 'Hair style' }), hairStyle),
      el('div', { class: 'field' }, el('span', { class: 'label-text', text: 'Outfit' }), outfit)),
    el('div', { class: 'field' }, el('span', { class: 'label-text', text: 'Body fit' }), fit),
    swatches('shirt', SHIRT, 'Top colour'),
    swatches('pants', PANTS, 'Trousers'),
    swatches('shoes', SHOES, 'Shoes'),
    el('div', { class: 'row' }, toggle('glasses', 'Glasses'), toggle('headphones', 'Headphones'), beard),
  );
  return root;
}

/** In-classroom editor: previews live on the user's 3D avatar. */
export function openAvatarEditor({ user, onPreview, onSaved }) {
  const original = { ...user.avatar };
  const look = { ...user.avatar };
  let saved = false;
  const saveBtn = el('button', { class: 'btn primary', type: 'button', text: 'Save look' });
  const body = el('div', { class: 'stack' },
    el('p', { class: 'muted', text: 'Changes preview live on your avatar in the classroom.' }),
    appearanceForm(look, onPreview),
    saveBtn);
  const dlg = modal('Customise your character', body, { onClose: () => { if (!saved) onPreview(original); } });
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
