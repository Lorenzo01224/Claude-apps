import { h } from './dom.js';
import { icon } from './icons.js';

export function toast(message, tone = 'success') {
  const el = h('div', { class: `toast toast-${tone}`, role: 'status', popover: 'manual' },
    icon(tone === 'error' ? 'warning' : 'check', 16), message);
  document.querySelectorAll('.toast').forEach((old) => old.remove());
  document.body.append(el);
  el.showPopover?.(); // "top layer": resta visibile anche sopra una finestra di dialogo
  setTimeout(() => el.remove(), tone === 'error' ? 6000 : 2600);
}
