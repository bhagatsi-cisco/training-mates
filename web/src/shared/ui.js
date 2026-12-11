/** Tiny DOM builder. Uses textContent only, never innerHTML, so user data can't inject markup. */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k === 'style') for (const [sk, sv] of Object.entries(v)) node.style.setProperty(sk, sv);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    node.append(c instanceof Node ? c : String(c));
  }
  return node;
}

export const $ = (sel, root = document) => root.querySelector(sel);

let toastHost;
export function toast(message, kind = 'info', ms = 3800) {
  if (!toastHost) {
    toastHost = el('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    document.body.append(toastHost);
  }
  const t = el('div', { class: `toast ${kind}`, text: message });
  toastHost.append(t);
  setTimeout(() => {
    t.classList.add('out');
    setTimeout(() => t.remove(), 400);
  }, ms);
}

export function initials(name) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');
}

export function firstName(name) {
  return name.split(/\s+/)[0];
}

export function timeLabel(ms) {
  const d = new Date(ms);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Simple accessible modal. Returns { close }. */
export function modal(title, body, { onClose, wide = false, dismissible = true } = {}) {
  const close = () => {
    backdrop.remove();
    document.removeEventListener('keydown', onKey);
    onClose?.();
  };
  const onKey = (e) => dismissible && e.key === 'Escape' && close();
  const backdrop = el('div', { class: 'modal-backdrop', onclick: (e) => dismissible && e.target === backdrop && close() },
    el('div', { class: `modal${wide ? ' wide' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      el('header', {}, el('h2', { text: title }), el('button', { class: 'icon-btn', 'aria-label': 'Close', text: '\u2715', hidden: !dismissible, onclick: close })),
      body));
  document.body.append(backdrop);
  document.addEventListener('keydown', onKey);
  backdrop.querySelector('input, button, select, textarea')?.focus();
  return { close };
}
