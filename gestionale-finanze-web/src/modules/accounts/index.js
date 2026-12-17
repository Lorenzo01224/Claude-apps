import { h, mount } from '../../ui/dom.js';
import { button, pageHeader, card, stat, empty, avatar, transactionTable, notice } from '../../ui/components.js';
import { field, textInput, textArea, select, amountInput, dateInput, readAmount, readDate } from '../../ui/fields.js';
import { formModal, confirmDialog } from '../../ui/modal.js';
import { toast } from '../../ui/toast.js';
import { ACCOUNT_TYPES, ACCOUNT_ICONS, COLORS } from '../../core/constants.js';
import { accountsWithBalance, filterTransactions, sortByDateDesc, wealth } from '../../core/finance.js';
import { formatMoney, formatSigned } from '../../core/money.js';
import { todayISO, formatDate } from '../../core/dates.js';
import { openTransactionForm } from '../transactions/form.js';
import { deleteTransaction } from '../transactions/index.js';
import { swatches, iconPicker } from './pickers.js';

const balanceFields = (cents) => [
  field('Saldo attuale', amountInput('balance', cents), { name: 'balance', hint: 'Usa il segno meno per un saldo negativo.' }),
  field('Aggiornato al', dateInput('date', todayISO()), { name: 'date' }),
];
const readBalance = (form) => ({ valueCents: readAmount(form, 'balance', { allowNegative: true }), date: readDate(form, 'date') });

function accountForm(ctx, account) {
  const used = new Set(ctx.state.accounts.map((a) => a.color));
  formModal({
    title: account ? 'Modifica conto' : 'Nuovo conto',
    fields: [
      field('Nome', textInput('name', account?.name ?? '', { placeholder: 'es. Fineco' }), { name: 'name' }),
      field('Banca o istituto', textInput('bank', account?.bank ?? ''), { name: 'bank' }),
      field('Tipologia', select('type', ACCOUNT_TYPES, account?.type ?? ACCOUNT_TYPES[0]), { name: 'type' }),
      h('div', { class: 'field' }, h('span', { class: 'label' }, 'Icona'), iconPicker('icon', ACCOUNT_ICONS, account?.icon ?? 'landmark')),
      h('div', { class: 'field wide' }, h('span', { class: 'label' }, 'Colore'),
        swatches('color', account?.color ?? COLORS.find((c) => !used.has(c)) ?? COLORS[0])),
      ...(account ? [] : balanceFields()),
      field('Descrizione (facoltativa)', textArea('description', account?.description ?? ''), { name: 'description', wide: true }),
    ],
    async onSubmit(form) {
      const el = form.elements;
      await ctx.repo.saveAccount({
        id: account?.id, name: el.name.value, bank: el.bank.value, type: el.type.value,
        icon: el.icon.value, color: el.color.value, description: el.description.value,
      }, account ? null : readBalance(form));
      toast(account ? 'Conto aggiornato' : 'Conto aggiunto');
    },
  });
}

/** Da dove viene il saldo attuale: rilevazione inserita ed eventuali movimenti successivi. */
function movementsHint(a) {
  const base = `Saldo inserito il ${formatDate(a.balanceDate)}`;
  if (!a.movementsCount) return base;
  const n = a.movementsCount === 1 ? '1 movimento' : `${a.movementsCount} movimenti`;
  return `${base}: ${formatMoney(a.declaredCents)}, ${formatSigned(a.movementsCents)} da ${n} successivi`;
}

function balanceForm(ctx, account) {
  formModal({
    title: `Aggiorna saldo · ${account.name}`,
    submitLabel: 'Aggiorna saldo',
    fields: [
      ...balanceFields(account.balanceCents),
      h('p', { class: 'hint wide' }, `Saldo inserito: ${formatMoney(account.declaredCents)} al ${formatDate(account.balanceDate)}. Il nuovo saldo sostituisce quello precedente: da quella data contano solo i movimenti registrati dopo.`),
    ],
    async onSubmit(form) {
      const balance = readBalance(form);
      await ctx.repo.setBalance(account.id, balance);
      toast(balance.date < account.balanceDate ? 'Rilevazione passata aggiunta allo storico' : 'Saldo aggiornato');
    },
  });
}

async function removeAccount(ctx, account) {
  const count = filterTransactions(ctx.state.transactions, { accountId: account.id }).length;
  const box = h('input', { type: 'checkbox' });
  const ok = await confirmDialog({
    title: `Eliminare "${account.name}"?`,
    message: 'Il conto e lo storico dei suoi saldi saranno rimossi, anche dal grafico del patrimonio. Per conservarne la storia puoi invece impostare il saldo a zero.',
    extra: count > 0 && h('div', {},
      h('p', { class: 'muted' }, `Ci sono ${count} movimenti collegati: restano nello storico e nelle statistiche, con il conto indicato come eliminato.`),
      h('label', { class: 'check' }, box, `Elimina anche i ${count} movimenti`)),
    confirmLabel: 'Elimina conto',
  });
  if (!ok) return;
  ctx.navigate('conti');
  await ctx.repo.deleteAccount(account.id, { withTransactions: box.checked });
  toast('Conto eliminato');
}

function detail(container, ctx, account) {
  const history = ctx.state.snapshots.filter((s) => s.entityId === account.id).sort((a, b) => b.date.localeCompare(a.date));
  const list = sortByDateDesc(filterTransactions(ctx.state.transactions, { accountId: account.id }));
  mount(container, 
    h('a', { href: '#conti', class: 'link back' }, '← Tutti i conti'),
    pageHeader(account.name, `${account.bank} · ${account.type}`,
      button('Aggiorna saldo', { variant: 'primary', iconName: 'refresh', onClick: () => balanceForm(ctx, account) }),
      button('Modifica', { iconName: 'pencil', onClick: () => accountForm(ctx, account) }),
      button('Elimina', { iconName: 'trash', onClick: () => removeAccount(ctx, account) })),
    account.description && h('p', { class: 'muted' }, account.description),
    h('div', { class: 'grid grid-2' },
      stat('Saldo attuale', formatMoney(account.balanceCents), { hero: true, hint: movementsHint(account) }),
      card('Storico dei saldi', h('div', { class: 'table-wrap scroll' }, h('table', { class: 'table' },
        h('tbody', {}, history.map((s) => h('tr', {},
          h('td', { class: 'muted' }, formatDate(s.date)),
          h('td', { class: 'num' }, formatMoney(s.valueCents)),
          h('td', { class: 'num' }, history.length > 1 && button('', {
            variant: 'ghost', iconName: 'trash', small: true, title: `Rimuovi rilevazione del ${formatDate(s.date)}`,
            onClick: async () => {
              if (await confirmDialog({ title: 'Rimuovere la rilevazione?', message: `${formatMoney(s.valueCents)} al ${formatDate(s.date)}.`, confirmLabel: 'Rimuovi' })) {
                await ctx.repo.deleteSnapshot(s.id);
              }
            },
          }))))))))),
    h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', { class: 'card-title' }, 'Operazioni del conto'),
        button('Nuova', { iconName: 'plus', small: true, onClick: () => openTransactionForm(ctx, { defaults: { accountId: account.id } }) })),
      list.length
        ? transactionTable(list, ctx.state, { onEdit: (t) => openTransactionForm(ctx, { transaction: t }), onDelete: (t) => deleteTransaction(ctx, t) })
        : empty('Nessuna operazione associata a questo conto.')));
}

function render(container, ctx) {
  const accounts = accountsWithBalance(ctx.state);
  const selected = accounts.find((a) => a.id === ctx.params[0]);
  if (selected) return detail(container, ctx, selected);

  const add = () => button('Aggiungi conto', { variant: 'primary', iconName: 'plus', onClick: () => accountForm(ctx) });
  mount(container, 
    pageHeader('Conti', 'Saldo attuale = ultimo saldo inserito + movimenti registrati dopo', add()),
    accounts.length ? h('div', {},
      stat('Liquidità totale', formatMoney(wealth(ctx.state).liquidity), { hero: true, hint: `${accounts.length} ${accounts.length === 1 ? 'conto' : 'conti'}` }),
      h('div', { class: 'grid grid-cards' }, accounts.map((a) => h('article', { class: 'card account', style: `--c:${a.color}` },
        h('div', { class: 'account-head' }, avatar(a),
          h('div', {}, h('h2', {}, a.name), h('span', { class: 'muted' }, `${a.bank} · ${a.type}`))),
        h('strong', { class: `account-balance ${a.balanceCents < 0 ? 'negative' : ''}` }, formatMoney(a.balanceCents)),
        h('span', { class: 'hint' }, movementsHint(a)),
        a.description && h('p', { class: 'muted clamp' }, a.description),
        h('div', { class: 'account-actions' },
          button('Aggiorna saldo', { iconName: 'refresh', small: true, onClick: () => balanceForm(ctx, a) }),
          button('Storico', { iconName: 'history', small: true, variant: 'ghost', onClick: () => ctx.navigate(`conti~${a.id}`) }),
          h('span', { class: 'spacer' }),
          button('', { variant: 'ghost', iconName: 'pencil', title: `Modifica ${a.name}`, small: true, onClick: () => accountForm(ctx, a) }),
          button('', { variant: 'ghost', iconName: 'trash', title: `Elimina ${a.name}`, small: true, onClick: () => removeAccount(ctx, a) }))))))
      : card(null, empty('Nessun conto. Aggiungi il tuo primo conto (es. Fineco, Trade Republic, Contanti).', add())),
    accounts.length > 0 && notice('Se un conto di un broker contiene anche titoli registrati in Investimenti, inserisci qui solo la liquidità, per non contare due volte lo stesso denaro.'));
}

export default { id: 'conti', label: 'Conti', icon: 'wallet', render };
