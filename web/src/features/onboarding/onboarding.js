import { api } from '../../shared/api.js';
import { el, modal, toast, firstName } from '../../shared/ui.js';
import { AvatarPreview } from '../../scene/preview.js';
import { appearanceForm } from '../avatar-editor/editor.js';

/** First-visit flow: choose male/female character, customise it, then pick a chair in the room. */
export function runOnboarding({ me, hasChair, isInstructor, onSaved, onPickSeat }) {
  const look = { ...me.avatar };
  const stage = el('div', { class: 'preview-stage' });
  const step1 = el('div', { class: 'onboarding-grid' },
    stage,
    el('div', { class: 'stack' },
      el('p', { class: 'muted', text: 'Choose your character and make it yours. You can change this any time from your profile.' }),
      appearanceForm(look, (l) => { Object.assign(look, l); preview.setLook(l); })));
  const next = el('button', { class: 'btn primary', type: 'button', text: 'Continue' });
  const step2 = el('div', { class: 'stack', hidden: true },
    el('div', { class: 'tips' },
      el('div', {}, el('strong', { text: isInstructor ? 'Your instructor station is ready' : hasChair ? 'Your seat is ready' : 'Pick a seat' }), el('p', { text: isInstructor ? 'Your avatar is ready at the instructor desk. Announce updates, guide the teams, and keep an eye on the room.' : hasChair ? 'You are already seated with your team. You can move or carry your chair any time.' : 'Click any glowing empty chair. Your character walks over and sits down.' })),
      el('div', {}, el('strong', { text: 'Carry your chair' }), el('p', { text: 'Already seated? Click a faint empty spot at another table to carry your chair there.' })),
      el('div', {}, el('strong', { text: 'Set your status' }), el('p', { text: 'Deep work, pairing, on a break… mates see it above your head.' })),
      el('div', {}, el('strong', { text: 'Walk to the boards' }), el('p', { text: 'Notice board (left), Task board (right), Kudos wall (back).' }))),
    el('button', { class: 'btn primary', type: 'button', text: isInstructor || hasChair ? 'Enter the classroom' : 'Let\u2019s go \u2014 pick my seat', onclick: () => { dlg.close(); onPickSeat(); } }));

  const dlg = modal(`Welcome to Training-Mates, ${firstName(me.displayName)}!`, el('div', { class: 'stack' }, step1, step2, next), {
    wide: true,
    dismissible: false,
    onClose: () => preview.dispose(),
  });
  const preview = new AvatarPreview(stage, { ...me, avatar: look });

  next.addEventListener('click', async () => {
    next.disabled = true;
    try {
      const { user } = await api('/api/me/onboarding', { method: 'POST', body: { avatar: look } });
      onSaved(user);
      step1.hidden = true;
      next.hidden = true;
      step2.hidden = false;
    } catch (err) {
      toast(err.message, 'error');
      next.disabled = false;
    }
  });
}
