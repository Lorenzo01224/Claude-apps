import { h } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';
import { COLORS } from '../../core/constants.js';

export function swatches(name, value) {
  const colors = COLORS.includes(value) ? COLORS : [...COLORS, value];
  return h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Colore' }, colors.map((c, i) =>
    h('label', { style: `--c:${c}` },
      h('input', { type: 'radio', name, value: c, checked: c === value, 'aria-label': `Colore ${i + 1}` }), h('span', {}))));
}

export function iconPicker(name, icons, value) {
  return h('div', { class: 'icon-picker', role: 'radiogroup', 'aria-label': 'Icona' }, icons.map((n) =>
    h('label', {}, h('input', { type: 'radio', name, value: n, checked: n === value, 'aria-label': n }), h('span', {}, icon(n, 17)))));
}
