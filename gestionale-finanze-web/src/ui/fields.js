/** Campi dei moduli, con messaggio di errore integrato. */
import { h } from './dom.js';
import { icon } from './icons.js';
import { formatDate, parseDate } from '../core/dates.js';
import { parseAmount, centsToInput } from '../core/money.js';

let counter = 0;

export function field(label, control, { name, hint, wide } = {}) {
  const id = `f${++counter}`;
  const input = control.matches('input,select,textarea') ? control : control.querySelector('input,select,textarea');
  if (input) input.id = id;
  return h('div', { class: `field${wide ? ' wide' : ''}`, 'data-field': name },
    h('label', { for: id }, label), control,
    hint && h('span', { class: 'hint' }, hint),
    h('span', { class: 'error', role: 'alert' }));
}

export function showErrors(root, errors) {
  root.querySelectorAll('[data-field]').forEach((el) => {
    const message = errors[el.dataset.field] ?? '';
    el.classList.toggle('invalid', Boolean(message));
    el.querySelector('.error').textContent = message;
  });
  root.querySelector('.invalid input, .invalid select, .invalid textarea')?.focus();
}

export const textInput = (name, value = '', props = {}) =>
  h('input', { type: 'text', name, value, maxlength: 200, autocomplete: 'off', ...props });

export const textArea = (name, value = '') => h('textarea', { name, rows: 2, maxlength: 2000, value });

export const select = (name, options, value, props = {}) =>
  h('select', { name, value, ...props }, options.map((o) =>
    h('option', { value: o.value ?? o }, o.label ?? o)));

export function amountInput(name, cents, props = {}) {
  const input = textInput(name, cents === undefined || cents === null ? '' : centsToInput(cents),
    { inputmode: 'decimal', placeholder: '0,00', maxlength: 24, ...props });
  return h('div', { class: 'affix' }, h('span', {}, '€'), input);
}

export const readAmount = (form, name, options) => parseAmount(form.elements[name].value, options) ?? NaN;

/** Data in formato GG/MM/AAAA, indipendente dalle impostazioni del browser, con calendario. */
export function dateInput(name, iso, { onChange, ...props } = {}) {
  const input = textInput(name, iso ? formatDate(iso) : '', {
    placeholder: 'GG/MM/AAAA', maxlength: 10, inputmode: 'numeric', ...props,
  });
  const picker = h('input', { type: 'date', class: 'native-date', tabindex: -1, 'aria-hidden': 'true' });
  const open = h('button', { type: 'button', class: 'date-btn', 'aria-label': 'Apri calendario' }, icon('calendar', 16));
  open.addEventListener('click', () => {
    picker.value = parseDate(input.value) ?? '';
    try { picker.showPicker(); } catch { input.focus(); }
  });
  picker.addEventListener('change', () => {
    if (!picker.value) return;
    input.value = formatDate(picker.value);
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  if (onChange) input.addEventListener('change', () => onChange(parseDate(input.value), input));
  return h('div', { class: 'date-field' }, input, open, picker);
}

export const readDate = (form, name) => parseDate(form.elements[name].value) ?? '';
