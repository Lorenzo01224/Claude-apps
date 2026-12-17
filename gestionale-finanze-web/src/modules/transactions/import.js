/** Importazione dei movimenti dai file delle banche, con anteprima e scelta sui doppioni. */
import { h, replace } from '../../ui/dom.js';
import { button, lookup } from '../../ui/components.js';
import { field, textInput, select } from '../../ui/fields.js';
import { formModal, openModal, confirmDialog } from '../../ui/modal.js';
import { toast } from '../../ui/toast.js';
import { TX_TYPES, INVESTMENT_OPS, IMPORT_SOURCES, AUTO_ACCOUNTS } from '../../core/constants.js';
import { formatSigned } from '../../core/money.js';
import { formatDate } from '../../core/dates.js';
import { compact } from '../../importing/common.js';
import { readStatement, ImportError } from '../../importing/index.js';
import { buildPreview, buildImport, categoryOptions, typeChoices, setItemType, incomplete } from '../../importing/plan.js';

const BANK_HINTS = { xlsx: 'fineco', csv: 'traderepublic' };

/** Conto proposto in base al tipo di file (Fineco in Excel, Trade Republic in CSV). */
function suggestAccount(accounts, fileName, current) {
  const hint = BANK_HINTS[fileName.toLowerCase().split('.').pop()];
  return accounts.find((a) => hint && compact(`${a.bank} ${a.name}`).includes(hint))?.id ?? current;
}

export function openImportDialog(ctx) {
  const accounts = ctx.state.accounts.filter((a) => !a.archived);
  if (!accounts.length) return toast('Prima crea il conto su cui importare i movimenti.', 'error');
  const account = select('accountId', accounts.map((a) => ({ value: a.id, label: a.name })), accounts[0].id);
  const file = h('input', { type: 'file', name: 'file', accept: '.xlsx,.csv' });
  file.addEventListener('change', () => {
    if (file.files[0]) account.value = suggestAccount(accounts, file.files[0].name, account.value);
  });

  formModal({
    title: 'Importa movimenti dalla banca',
    submitLabel: 'Leggi il file',
    fields: [
      field('File esportato dalla banca', file, { name: 'file', wide: true,
        hint: 'Fineco: lista movimenti in Excel (.xlsx). Trade Republic: esportazione operazioni (.csv). Il file non va modificato.' }),
      field('Conto su cui importare', account, { name: 'accountId' }),
      field('Il tuo nome (intestatario)', textInput('holder', ctx.state.settings.holderName, { placeholder: 'es. Mario Rossi' }), {
        name: 'holder', hint: 'Serve a riconoscere i bonifici tra i tuoi conti. Nel file Fineco è già scritto.' }),
      h('p', { class: 'hint wide' }, 'Prima di salvare vedrai un\'anteprima. I saldi dei conti cambiano solo per i movimenti datati dopo l\'ultimo saldo inserito.'),
    ],
    async onSubmit(form) {
      const chosen = file.files[0];
      if (!chosen) throw Object.assign(new Error('Scegli il file.'), { errors: { file: 'Scegli il file da importare.' } });
      const holder = form.elements.holder.value.trim();
      let statement;
      try {
        statement = await readStatement(chosen.name, await chosen.arrayBuffer(), { holder });
      } catch (error) {
        if (error instanceof ImportError) throw Object.assign(error, { errors: { file: error.message } });
        throw error;
      }
      if (!statement.holder && !holder) {
        throw Object.assign(new Error('Nome mancante'), { errors: { holder: 'Scrivi il tuo nome come appare in banca: serve a riconoscere i soldi che sposti tra i tuoi conti, che non sono entrate né uscite.' } });
      }
      if (!statement.rows.length) throw Object.assign(new Error('Nessun movimento'), { errors: { file: 'Il file non contiene movimenti da importare.' } });
      // il modulo si chiude e si apre l'anteprima
      setTimeout(() => openPreview(ctx, { statement, accountId: form.elements.accountId.value, fileName: chosen.name, holder: statement.holder || holder }));
    },
  });
}

const FILTERS = [
  { value: 'all', label: 'Tutte le righe' },
  { value: 'duplicate', label: 'Movimenti che hai già' },
  { value: 'transfer', label: 'Trasferimenti' },
  { value: 'investment', label: 'Operazioni su titoli' },
  { value: 'review', label: 'Da controllare' },
  { value: 'imported', label: 'Già importate' },
];

const ACTIONS = {
  new: [{ value: 'import', label: 'Aggiungi' }, { value: 'skip', label: 'Non aggiungere' }],
  duplicate: [{ value: 'keep', label: 'Non aggiungere (ce l\'hai già)' }, { value: 'replace', label: 'Usa quello della banca' }, { value: 'both', label: 'Tienili entrambi' }],
};

function openPreview(ctx, { statement, accountId, fileName, holder }) {
  const { state } = ctx;
  const items = buildPreview(statement, state, accountId);
  const names = lookup(state);
  const others = [
    ...state.accounts.filter((a) => !a.archived && a.id !== accountId).map((a) => ({ value: a.id, label: a.name })),
    // conti che l'importazione può creare, se non esistono già
    ...Object.entries(AUTO_ACCOUNTS).filter(([key]) => items.some((i) => i.otherAccountId === key) || !state.accounts.some((a) => !a.archived && a.name === AUTO_ACCOUNTS[key].name))
      .map(([key, def]) => ({ value: key, label: `${def.name} (nuovo)` })),
  ];
  const nameOf = (id) => AUTO_ACCOUNTS[id]?.name ?? names.accountName(id);
  let filter = 'all';

  const count = (test) => items.filter(test).length;
  const counter = h('span', { class: 'muted', 'aria-live': 'polite' });
  const body = h('tbody', {});
  let confirm;

  const updateCounter = () => {
    const chosen = items.filter((i) => ['import', 'replace', 'both'].includes(i.action));
    const tx = chosen.filter((i) => i.row.kind === 'cash').length;
    const ops = chosen.length - tx;
    const replaced = count((i) => i.action === 'replace');
    counter.textContent = `Verranno aggiunti ${tx} movimenti e ${ops} operazioni su titoli${replaced ? `; ${replaced} tuoi movimenti sostituiti` : ''}.`;
    if (confirm) confirm.disabled = chosen.length === 0;
  };

  const proposal = (item) => {
    const { row } = item;
    if (row.kind === 'investment') return h('span', { class: 'tag' }, `Titoli · ${INVESTMENT_OPS[row.op.kind]}`);
    if (item.status === 'imported') return h('span', { class: 'muted' }, TX_TYPES[item.type ?? row.suggested]?.label ?? '');
    const type = select('type', typeChoices(row).map((t) => ({ value: t, label: TX_TYPES[t].label })), item.type, {
      'aria-label': 'Tipo', onChange: (e) => { setItemType(item, e.target.value, state, accountId); redraw(item); updateCounter(); },
    });
    const detail = item.type === 'transfer'
      ? select('other', [{ value: '', label: row.amountCents > 0 ? 'Dal conto…' : 'Al conto…' }, ...others], item.otherAccountId, {
        'aria-label': row.amountCents > 0 ? 'Conto di provenienza' : 'Conto di destinazione',
        class: item.otherAccountId ? '' : 'bad',
        onChange: (e) => {
          item.otherAccountId = e.target.value;
          // stesso IBAN: stessa scelta per le righe non ancora decise
          if (row.iban) items.filter((i) => i !== item && i.row.iban === row.iban && i.type === 'transfer' && !i.otherAccountId)
            .forEach((i) => { i.otherAccountId = item.otherAccountId; redraw(i); });
          redraw(item);
        },
      })
      : select('category', categoryOptions(state, item.type).map((c) => ({ value: c.id, label: c.isNew ? `${c.name} (nuova)` : c.name })), item.categoryId, {
        'aria-label': 'Categoria', onChange: (e) => { item.categoryId = e.target.value; },
      });
    return h('div', { class: 'import-choice' }, type, detail);
  };

  const rowView = (item) => {
    const { row } = item;
    const action = item.status === 'imported'
      ? h('span', { class: 'muted' }, 'Già importata')
      : select('action', ACTIONS[item.status], item.action, {
        'aria-label': 'Scelta', onChange: (e) => { item.action = e.target.value; updateCounter(); },
      });
    const m = item.match;
    return h('tr', { class: item.status === 'imported' ? 'muted' : '' },
      h('td', { class: 'nowrap' }, formatDate(row.date)),
      h('td', {},
        h('span', { class: 'cell-main' }, row.description),
        row.notes && h('span', { class: 'cell-sub clamp', title: row.notes }, row.notes),
        item.outside && item.type === 'transfer' && item.otherAccountId === item.autoAccountId && h('span', { class: 'cell-sub' }, `Bonifico tra conti tuoi: registrato come trasferimento ${row.amountCents > 0 ? 'da' : 'verso'} «${nameOf(item.otherAccountId)}», non conta come entrata né uscita.`),
        m && h('span', { class: 'cell-sub warning-text' },
          `Ce l'hai già: «${m.description}» del ${formatDate(m.date)} (${TX_TYPES[m.type].label.toLowerCase()}${m.type === 'transfer' ? ` ${names.accountName(m.accountId)} → ${names.accountName(m.toAccountId)}` : ''})`)),
      h('td', { class: `num nowrap ${row.amountCents > 0 ? 'positive' : 'negative'}` }, formatSigned(row.amountCents)),
      h('td', {}, proposal(item)),
      h('td', {}, action));
  };

  const views = new Map();
  const redraw = (item) => {
    const next = rowView(item);
    views.get(item)?.replaceWith(next);
    views.set(item, next);
  };
  const matches = (i, f) => {
    if (f === 'imported' || f === 'duplicate') return i.status === f;
    if (i.status === 'imported') return false;
    if (f === 'investment') return i.row.kind === 'investment';
    if (f === 'transfer') return i.type === 'transfer';
    if (f === 'review') return Boolean(i.row.review);
    return true;
  };
  const visible = (i) => matches(i, filter);
  const draw = () => {
    views.clear();
    const shown = items.filter(visible);
    replace(body, shown.length ? shown.map((i) => { const v = rowView(i); views.set(i, v); return v; })
      : h('tr', {}, h('td', { colspan: 5, class: 'muted' }, 'Nessuna riga in questo elenco.')));
  };

  const imported = count((i) => i.status === 'imported');
  const duplicates = count((i) => i.status === 'duplicate');
  const outside = items.filter((i) => i.outside && i.type === 'transfer' && i.otherAccountId === i.autoAccountId && i.status !== 'imported');
  const cash = items.filter((i) => i.row.cashDesk && i.type === 'transfer' && i.status !== 'imported' && Object.hasOwn(AUTO_ACCOUNTS, i.otherAccountId));
  const points = [
    duplicates && `${duplicates} movimenti li hai già (inseriti a mano o da un altro file): non vengono aggiunti di nuovo.`,
    imported && `${imported} righe erano già state importate in precedenza: saltate.`,
    outside.length && `${outside.length} bonifici tra te e tuoi conti che non sono nel programma: registrati come trasferimenti ${Object.hasOwn(AUTO_ACCOUNTS, outside[0].otherAccountId) ? 'su un nuovo conto' : 'sul conto'} «${nameOf(outside[0].otherAccountId)}», così non contano come entrate né uscite.`,
    cash.length && `${cash.length} prelievi o versamenti di contanti: registrati come trasferimenti sul nuovo conto «Contanti».`,
    statement.skipped && `${statement.skipped} righe non ancora contabilizzate dalla banca: ignorate.`,
    statement.netted && `${statement.netted} canoni mensili azzerati dallo sconto della banca: non importati, perché non hai pagato nulla.`,
    'I saldi dei conti cambiano solo per i movimenti datati dopo l\'ultimo saldo inserito.',
  ].filter(Boolean);

  const bulk = (action) => {
    items.filter((i) => i.status === 'new' && visible(i)).forEach((i) => { i.action = action; });
    draw(); updateCounter();
  };

  const details = h('div', { class: 'import-details', hidden: true },
    h('div', { class: 'filters' },
      field('Mostra', select('filter', FILTERS.map((f) => ({ ...f, label: `${f.label} (${count((i) => matches(i, f.value))})` })), filter, {
        onChange: (e) => { filter = e.target.value; draw(); },
      })),
      h('div', { class: 'field' }, h('span', { class: 'label' }, 'Righe nuove mostrate'),
        h('div', { class: 'inline-actions' },
          button('Aggiungi tutte', { small: true, onClick: () => bulk('import') }),
          button('Non aggiungere nessuna', { small: true, onClick: () => bulk('skip') })))),
    h('div', { class: 'table-wrap import-table' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Data'), h('th', {}, 'Descrizione'), h('th', { class: 'num' }, 'Importo'), h('th', {}, 'Come registrarla'), h('th', {}, 'Scelta'))),
      body)));
  const toggle = button('Controlla riga per riga (facoltativo)', {
    variant: 'ghost', iconName: 'search', small: true,
    onClick: () => { details.hidden = !details.hidden; toggle.lastChild.textContent = details.hidden ? 'Controlla riga per riga (facoltativo)' : 'Nascondi i dettagli'; },
  });

  const modal = openModal({
    title: `Importa da ${statement.bank} in «${names.accountName(accountId)}»`,
    size: 'wide',
    body: [
      h('p', { class: 'import-lead' }, h('strong', {}, 'È tutto pronto.'), ' Ho già deciso io come registrare ogni riga: puoi premere "Importa" direttamente.'),
      h('ul', { class: 'import-summary' }, points.map((p) => h('li', {}, p))),
      toggle,
      details,
    ],
    footer: (close) => {
      confirm = button('Importa', {
        variant: 'primary', iconName: 'upload',
        onClick: async () => {
          const missing = incomplete(items);
          if (missing.length) {
            filter = 'transfer'; draw(); details.hidden = false;
            return toast(`${missing.length} trasferimenti senza l'altro conto: sceglilo oppure cambia il tipo in entrata o uscita.`, 'error');
          }
          confirm.disabled = true;
          try {
            const result = await ctx.repo.importStatement({
              source: statement.source, accountId, fileName, holderName: holder || undefined, ...buildImport(items, accountId),
            });
            close();
            toast(`Importati ${result.transactions} movimenti e ${result.operations} operazioni su titoli${result.replaced ? `, ${result.replaced} sostituiti` : ''}.`);
          } catch (error) {
            confirm.disabled = false;
            toast(`Importazione non riuscita, nessun dato modificato: ${error.message}`, 'error');
          }
        },
      });
      return [counter, h('span', { class: 'spacer' }), button('Annulla', { variant: 'ghost', onClick: close }), confirm];
    },
  });
  draw();
  updateCounter();
  return modal;
}

/** Elenco delle importazioni, con annullamento (in Impostazioni). */
export function importHistory(ctx) {
  const { imports } = ctx.state;
  const names = lookup(ctx.state);
  if (!imports.length) return h('p', { class: 'muted' }, 'Nessuna importazione. Puoi importare i movimenti dalla pagina Movimenti.');
  return h('ul', { class: 'rows actions-list' }, imports.map((b) => h('li', {},
    h('div', {},
      h('strong', {}, `${IMPORT_SOURCES[b.source]} · ${names.accountName(b.accountId)}`),
      h('p', { class: 'muted' }, `${formatDate(b.importedAt.slice(0, 10))} · ${b.fileName || 'file'} · ${b.transactions} movimenti, ${b.operations} operazioni su titoli${b.replaced.length ? `, ${b.replaced.length} tuoi movimenti sostituiti` : ''}`)),
    button('Annulla', {
      iconName: 'restore', small: true,
      onClick: async () => {
        const ok = await confirmDialog({
          title: 'Annullare questa importazione?',
          message: `Verranno tolti i movimenti e le operazioni su titoli aggiunti${b.replaced.length ? ', e rimessi i tuoi movimenti che erano stati sostituiti' : ''}. Le modifiche fatte dopo ai movimenti importati andranno perse.`,
          confirmLabel: 'Annulla importazione',
        });
        if (!ok) return;
        const result = await ctx.repo.undoImport(b.id);
        toast(result.lost ? `Importazione annullata; ${result.lost} movimenti sostituiti non sono ripristinabili (conto o categoria eliminati).` : 'Importazione annullata');
      },
    }))));
}
