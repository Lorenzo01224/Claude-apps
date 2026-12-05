/** Scelta della piattaforma: i conti inseriti, con la possibilità di scriverne un'altra. */
import { h } from '../../ui/dom.js';
import { select, textInput } from '../../ui/fields.js';

const OTHER = '__altro__';

export function platformInput(state, value = '') {
  const names = [...new Set([
    ...state.accounts.filter((a) => !a.archived).map((a) => a.name),
    ...state.investments.map((i) => i.platform),
  ])].filter(Boolean).filter((n, i, all) => all.findIndex((x) => x.toLocaleLowerCase('it') === n.toLocaleLowerCase('it')) === i);
  const input = textInput('platform', value, { 'aria-label': 'Nome della piattaforma', placeholder: 'Nome' });
  if (!names.length) return input;

  const match = names.find((n) => n.toLocaleLowerCase('it') === value.toLocaleLowerCase('it'));
  const choice = select('platformChoice', [
    { value: '', label: 'Scegli…' }, ...names.map((n) => ({ value: n, label: n })), { value: OTHER, label: 'Altro…' },
  ], match ?? (value ? OTHER : ''));
  if (match) input.value = match;
  input.hidden = choice.value !== OTHER;
  choice.addEventListener('change', () => {
    input.hidden = choice.value !== OTHER;
    input.value = choice.value === OTHER ? '' : choice.value;
    if (!input.hidden) input.focus();
  });
  return h('div', { class: 'platform-field' }, choice, input);
}
