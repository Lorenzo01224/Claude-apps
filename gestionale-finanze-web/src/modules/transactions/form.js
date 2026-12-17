/** Inserimento e modifica di un movimento. */
import { h, replace } from '../../ui/dom.js';
import { field, textInput, textArea, select, amountInput, dateInput, readAmount, readDate } from '../../ui/fields.js';
import { formModal, openModal } from '../../ui/modal.js';
import { button } from '../../ui/components.js';
import { toast } from '../../ui/toast.js';
import { TX_TYPES } from '../../core/constants.js';
import { todayISO, formatDate } from '../../core/dates.js';

export function openTransactionForm(ctx, { transaction, defaults = {} } = {}) {
  const { state } = ctx;
  const t = transaction ?? { type: 'expense', date: todayISO(), ...defaults };
  const accounts = state.accounts.filter((a) => !a.archived || a.id === t.accountId || a.id === t.toAccountId);

  if (!accounts.length) {
    openModal({
      title: 'Prima crea un conto',
      size: 'narrow',
      body: h('p', {}, 'Per registrare un movimento serve almeno un conto.'),
      footer: (close) => button('Vai ai conti', { variant: 'primary', onClick: () => { close(); ctx.navigate('conti'); } }),
    });
    return;
  }

  const defaultAccount = accounts.some((a) => a.id === state.settings.defaultAccountId)
    ? state.settings.defaultAccountId : accounts[0].id;
  const accountOptions = accounts.map((a) => ({ value: a.id, label: a.name + (a.archived ? ' (eliminato)' : '') }));

  const types = h('div', { class: 'segmented wide', role: 'radiogroup', 'aria-label': 'Tipo di operazione' },
    Object.entries(TX_TYPES).map(([value, { label }]) => h('label', {},
      h('input', { type: 'radio', name: 'type', value, checked: value === t.type }), h('span', {}, label))));

  const category = select('categoryId', [], '');
  const categoryField = field('Categoria', category, { name: 'categoryId' });
  const from = select('accountId', accountOptions, t.accountId || defaultAccount);
  const fromField = field('Conto', from, { name: 'accountId' });
  const toField = field('Al conto', select('toAccountId', [{ value: '', label: 'Scegli…' }, ...accountOptions], t.toAccountId ?? ''), { name: 'toAccountId' });

  const syncType = (type) => {
    const transfer = type === 'transfer';
    categoryField.hidden = transfer;
    toField.hidden = !transfer;
    fromField.querySelector('label').textContent = transfer ? 'Dal conto' : 'Conto';
    const options = state.categories.filter((c) => c.type === type).sort((a, b) => a.name.localeCompare(b.name, 'it'));
    replace(category, h('option', { value: '' }, 'Scegli…'), options.map((c) => h('option', { value: c.id }, c.name)));
    category.value = options.some((c) => c.id === t.categoryId) ? t.categoryId : '';
  };
  types.addEventListener('change', (e) => syncType(e.target.value));
  syncType(t.type);

  formModal({
    title: transaction ? 'Modifica operazione' : 'Nuova operazione',
    submitLabel: transaction ? 'Salva modifiche' : 'Registra',
    extraAction: transaction ? null : 'Salva e aggiungi',
    fields: [
      types,
      field('Importo', amountInput('amount', t.amountCents), { name: 'amount' }),
      field('Data', dateInput('date', t.date), { name: 'date' }),
      field('Descrizione', textInput('description', t.description ?? ''), { name: 'description', wide: true }),
      categoryField, fromField, toField,
      field('Note (facoltative)', textArea('notes', t.notes ?? ''), { name: 'notes', wide: true }),
      h('p', { class: 'hint wide' }, 'Il movimento entra nello storico e nelle statistiche e aggiorna il saldo del conto, se è datato dopo l\'ultimo saldo inserito.'),
    ],
    async onSubmit(form, { keepOpen }) {
      const el = form.elements;
      const record = {
        id: transaction?.id,
        type: el.type.value,
        amountCents: readAmount(form, 'amount'),
        date: readDate(form, 'date'),
        description: el.description.value,
        categoryId: el.categoryId.value,
        accountId: el.accountId.value,
        toAccountId: el.toAccountId.value,
        notes: el.notes.value,
      };
      await ctx.repo.saveTransaction(record);
      toast(transaction ? 'Operazione aggiornata' : `Operazione registrata (${formatDate(record.date)})`);
      if (keepOpen) {
        for (const name of ['amount', 'description', 'notes']) el[name].value = '';
        el.amount.focus();
      }
    },
  });
}
