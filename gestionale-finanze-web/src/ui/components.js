/** Componenti riutilizzabili. */
import { h } from './dom.js';
import { icon } from './icons.js';
import { formatMoney, formatSigned, formatPercent } from '../core/money.js';
import { formatDate } from '../core/dates.js';
import { HELP } from './help.js';

export const button = (label, { variant = 'secondary', iconName, onClick, type = 'button', title, small, ...rest } = {}) =>
  h('button', {
    class: `btn btn-${variant}${small ? ' btn-sm' : ''}${label ? '' : ' btn-icon'}`,
    type, title, 'aria-label': label ? undefined : title, onClick, ...rest,
  }, iconName && icon(iconName, small ? 15 : 17), label);

export const pageHeader = (title, subtitle, ...actions) =>
  h('header', { class: 'page-header' },
    h('div', {}, h('h1', {}, title), subtitle && h('p', { class: 'muted' }, subtitle)),
    h('div', { class: 'actions' }, actions));

/** Riquadro con titolo; se per il titolo esiste una spiegazione compare l'icona "?". */
export const card = (title, ...content) =>
  h('section', { class: 'card' }, title && h('h2', { class: 'card-title' }, title, HELP[title] && helpTip(HELP[title], `Cosa significa "${title}"?`)), content);

/** Icona "?" con una spiegazione: si apre passando sopra, con il tasto Tab o toccando. */
export function helpTip(text, label = 'Cosa significa?') {
  const tip = h('span', { class: 'help-pop', role: 'tooltip' }, text);
  const wrap = h('span', { class: 'help' },
    h('button', {
      type: 'button', class: 'help-btn', 'aria-label': label, 'aria-expanded': 'false',
      onClick: (e) => {
        const open = !wrap.classList.contains('open');
        document.querySelectorAll('.help.open').forEach((x) => x.classList.remove('open'));
        wrap.classList.toggle('open', open);
        e.currentTarget.setAttribute('aria-expanded', String(open));
      },
      onBlur: () => wrap.classList.remove('open'),
    }, '?'), tip);
  return wrap;
}

export const stat = (label, value, { tone, hint, hero, help = HELP[label] } = {}) =>
  h('div', { class: `card stat${hero ? ' stat-hero' : ''}` },
    h('span', { class: 'stat-label' }, label, help && helpTip(help, `Cosa significa "${label}"?`)),
    h('strong', { class: `stat-value ${tone ?? ''}` }, value),
    hint && h('span', { class: 'stat-hint' }, hint));

export const empty = (message, action) =>
  h('div', { class: 'empty' }, icon('info', 22), h('p', {}, message), action);

export const notice = (message, tone = 'info') =>
  h('div', { class: `notice notice-${tone}`, role: tone === 'warning' ? 'alert' : 'note' },
    icon(tone === 'warning' ? 'warning' : 'info'), h('span', {}, message));

export const dot = (color) => h('span', { class: 'dot', style: `background:${color}` });

export const avatar = (account) =>
  h('span', { class: 'avatar', style: `--c:${account.color}` }, icon(account.icon, 18));

export const toneOf = (cents) => (cents > 0 ? 'positive' : cents < 0 ? 'negative' : '');

export function gainText(cents, pct) {
  return `${formatSigned(cents)} (${pct === null ? 'n.d.' : formatPercent(pct, { signed: true })})`;
}

export function lookup(state) {
  const accounts = new Map(state.accounts.map((a) => [a.id, a]));
  const categories = new Map(state.categories.map((c) => [c.id, c]));
  return {
    account: (id) => accounts.get(id),
    accountName: (id) => {
      const a = accounts.get(id);
      return a ? a.name + (a.archived ? ' (eliminato)' : '') : '—';
    },
    category: (id) => categories.get(id) ?? { name: '—', color: '#64748b' },
  };
}

/** Tabella dei movimenti, usata da dashboard, movimenti e dettaglio conto. */
export function transactionTable(transactions, state, { onEdit, onDelete } = {}) {
  const names = lookup(state);
  const actions = Boolean(onEdit || onDelete);
  return h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
    h('thead', {}, h('tr', {},
      h('th', {}, 'Data'), h('th', {}, 'Descrizione'), h('th', {}, 'Categoria'), h('th', {}, 'Conto'),
      h('th', { class: 'num' }, 'Importo'), actions && h('th', { class: 'num' }, h('span', { class: 'sr-only' }, 'Azioni')))),
    h('tbody', {}, transactions.map((t) => {
      const transfer = t.type === 'transfer';
      const category = transfer ? { name: 'Trasferimento', color: '#94a3b8' } : names.category(t.categoryId);
      const amount = t.type === 'expense' ? formatSigned(-t.amountCents)
        : t.type === 'income' ? formatSigned(t.amountCents) : formatMoney(t.amountCents);
      return h('tr', { 'data-id': t.id },
        h('td', { class: 'nowrap muted' }, formatDate(t.date)),
        h('td', {}, h('span', { class: 'cell-main' }, t.description), t.notes && h('span', { class: 'cell-sub' }, t.notes)),
        h('td', {}, h('span', { class: 'tag' }, dot(category.color), category.name)),
        h('td', {}, transfer
          ? h('span', { class: 'route' }, names.accountName(t.accountId), icon('arrow', 13), names.accountName(t.toAccountId))
          : names.accountName(t.accountId)),
        h('td', { class: `num amount ${t.type === 'income' ? 'positive' : t.type === 'expense' ? 'negative' : 'muted'}` }, amount),
        actions && h('td', { class: 'num nowrap' },
          onEdit && button('', { variant: 'ghost', iconName: 'pencil', title: `Modifica ${t.description}`, small: true, onClick: () => onEdit(t) }),
          onDelete && button('', { variant: 'ghost', iconName: 'trash', title: `Elimina ${t.description}`, small: true, onClick: () => onDelete(t) })));
    }))));
}

/** Elenco a barre orizzontali (classifiche per categoria). */
export function barList(rows, color) {
  const max = Math.max(...rows.map((r) => r.total), 1);
  return h('ul', { class: 'bar-list' }, rows.map((r) =>
    h('li', { title: `${r.label}: ${formatMoney(r.total)} (${formatPercent(r.share)})` },
      h('div', { class: 'bar-head' },
        h('span', { class: 'tag' }, dot(r.color), r.label),
        h('span', { class: 'bar-value' }, h('strong', {}, formatMoney(r.total)), h('span', { class: 'muted' }, formatPercent(r.share)))),
      h('div', { class: 'bar-track' }, h('div', { class: 'bar-fill', style: `width:${(r.total / max) * 100}%;background:${color ?? r.color}` })))));
}
