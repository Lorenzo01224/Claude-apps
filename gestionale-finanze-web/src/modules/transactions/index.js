import { h, replace, mount } from '../../ui/dom.js';
import { button, pageHeader, card, empty, transactionTable, notice } from '../../ui/components.js';
import { field, select, dateInput, textInput } from '../../ui/fields.js';
import { confirmDialog } from '../../ui/modal.js';
import { toast } from '../../ui/toast.js';
import { TX_TYPES } from '../../core/constants.js';
import { filterTransactions, sortByDateDesc, totals } from '../../core/finance.js';
import { formatMoney, formatSigned } from '../../core/money.js';
import { formatDate } from '../../core/dates.js';
import { openTransactionForm } from './form.js';
import { openImportDialog } from './import.js';

const PAGE = 100;
const NONE = { search: '', type: '', categoryId: '', accountId: '', from: '', to: '' };
let filters = { ...NONE }; // restano attivi mentre si naviga
let limit = PAGE;

export async function deleteTransaction(ctx, t) {
  const ok = await confirmDialog({
    title: 'Eliminare l\'operazione?',
    message: `"${t.description}" del ${formatDate(t.date)}, ${formatMoney(t.amountCents)}. L'azione non è reversibile.`,
    confirmLabel: 'Elimina',
  });
  if (!ok) return;
  await ctx.repo.deleteTransaction(t.id);
  toast('Operazione eliminata');
}

function render(container, ctx) {
  const { state } = ctx;
  // filtri che puntano a elementi non più esistenti vengono azzerati
  if (!state.accounts.some((a) => a.id === filters.accountId)) filters.accountId = '';
  if (!state.categories.some((c) => c.id === filters.categoryId)) filters.categoryId = '';

  const results = h('div', {});
  const update = () => {
    const list = sortByDateDesc(filterTransactions(state.transactions, filters));
    const sums = totals(list);
    replace(results,
      filters.from && filters.to && filters.from > filters.to && notice('La data iniziale è successiva a quella finale.', 'warning'),
      h('div', { class: 'summary-line' },
        h('span', {}, `${list.length} ${list.length === 1 ? 'operazione' : 'operazioni'}`),
        h('span', {}, 'Entrate ', h('strong', { class: 'positive' }, formatMoney(sums.income))),
        h('span', {}, 'Uscite ', h('strong', { class: 'negative' }, formatMoney(sums.expense))),
        h('span', {}, 'Differenza ', h('strong', {}, formatSigned(sums.net)))),
      list.length
        ? transactionTable(list.slice(0, limit), state, {
          onEdit: (t) => openTransactionForm(ctx, { transaction: t }),
          onDelete: (t) => deleteTransaction(ctx, t),
        })
        : empty(state.transactions.length ? 'Nessuna operazione corrisponde ai filtri.' : 'Non hai ancora registrato operazioni.'),
      list.length > limit && button(`Mostra altre (${list.length - limit})`, { onClick: () => { limit += PAGE; update(); } }));
  };

  const set = (key, value) => { filters[key] = value; limit = PAGE; update(); };
  const dateFilter = (key, label) => field(label, dateInput(key, filters[key], {
    onChange: (iso, input) => {
      input.classList.toggle('bad', Boolean(input.value) && !iso);
      set(key, iso ?? '');
    },
  }));
  const choose = (key, options) => select(key, options, filters[key], { onChange: (e) => set(key, e.target.value) });

  const bar = h('div', { class: 'filters' },
    field('Cerca', textInput('search', filters.search, { placeholder: 'Descrizione o note', onInput: (e) => set('search', e.target.value) })),
    field('Tipo', choose('type', [{ value: '', label: 'Tutti' }, ...Object.entries(TX_TYPES).map(([value, v]) => ({ value, label: v.label }))])),
    field('Categoria', choose('categoryId', [{ value: '', label: 'Tutte' },
      ...state.categories.map((c) => ({ value: c.id, label: `${c.name}${c.type === 'income' ? ' (entrata)' : ''}` }))])),
    field('Conto', choose('accountId', [{ value: '', label: 'Tutti' },
      ...state.accounts.map((a) => ({ value: a.id, label: a.name + (a.archived ? ' (eliminato)' : '') }))])),
    dateFilter('from', 'Dal'),
    dateFilter('to', 'Al'),
    button('Azzera filtri', { variant: 'ghost', onClick: () => { filters = { ...NONE }; ctx.refresh(); } }));

  mount(container, 
    pageHeader('Movimenti', 'Storico cronologico, dal più recente',
      button('Importa da banca', { iconName: 'upload', onClick: () => openImportDialog(ctx) }),
      button('Nuova operazione', { variant: 'primary', iconName: 'plus', onClick: () => openTransactionForm(ctx) })),
    card(null, bar, results));
  update();
}

export default { id: 'movimenti', label: 'Movimenti', icon: 'transfer', render };
