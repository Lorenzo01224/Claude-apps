import { h, mount } from '../../ui/dom.js';
import { button, pageHeader, card, stat, empty, barList, notice, toneOf, gainText } from '../../ui/components.js';
import { field, textInput, textArea, select, amountInput, dateInput, readAmount, readDate } from '../../ui/fields.js';
import { donutChart } from '../../ui/charts.js';
import { formModal, confirmDialog, openModal } from '../../ui/modal.js';
import { toast } from '../../ui/toast.js';
import { INVESTMENT_TYPES, COLORS } from '../../core/constants.js';
import { investmentSummary } from '../../core/finance.js';
import { formatMoney, formatPercent, sum } from '../../core/money.js';
import { todayISO, formatDate } from '../../core/dates.js';

import { platformInput } from './platform.js';
import { openPlanForm, planBanners } from './plan.js';
import { openTrackedForm, openLotForm, openPriceForm, openTrackedDetail } from './tracked.js';
import { importedOperations } from './imported.js';
import { refreshPrices } from '../../app/refreshPrices.js';
import { pricesAvailable } from '../../data/prices.js';
import { formatQuantity, formatPrice, buildSeries } from '../../core/tracking.js';

let groupBy = 'name';

const valueFields = (inv) => [
  field('Capitale investito', amountInput('capital', inv?.capitalCents), { name: 'capital' }),
  field('Valore attuale', amountInput('value', inv?.valueCents), { name: 'value' }),
  field('Aggiornato al', dateInput('date', todayISO()), { name: 'date' }),
];
const readValue = (form) => ({
  capitalCents: readAmount(form, 'capital'), valueCents: readAmount(form, 'value'), date: readDate(form, 'date'),
});

function investmentForm(ctx, inv) {
  formModal({
    title: inv ? 'Modifica investimento' : 'Nuovo investimento',
    fields: [
      field('Nome dello strumento', textInput('name', inv?.name ?? '', { placeholder: 'es. ETF azionario globale' }), { name: 'name', wide: true }),
      field('Tipologia', select('type', INVESTMENT_TYPES, inv?.type ?? 'ETF'), { name: 'type' }),
      field('Piattaforma o intermediario', platformInput(ctx.state, inv?.platform ?? ''), { name: 'platform' }),
      ...(inv ? [] : valueFields()),
      field('Note (facoltative)', textArea('notes', inv?.notes ?? ''), { name: 'notes', wide: true }),
    ],
    async onSubmit(form) {
      const el = form.elements;
      await ctx.repo.saveInvestment(
        { id: inv?.id, name: el.name.value, type: el.type.value, platform: el.platform.value, notes: el.notes.value },
        inv ? null : readValue(form));
      toast(inv ? 'Investimento aggiornato' : 'Investimento aggiunto');
    },
  });
}

function valueForm(ctx, inv) {
  formModal({
    title: `Aggiorna valore · ${inv.name}`,
    submitLabel: 'Aggiorna',
    fields: [...valueFields(inv),
      h('p', { class: 'hint wide' }, `Ultima rilevazione: ${formatDate(inv.valueDate)}. Se hai versato o prelevato, aggiorna anche il capitale investito.`)],
    async onSubmit(form) {
      const value = readValue(form);
      await ctx.repo.saveInvestment(inv, value);
      toast(value.date < inv.valueDate ? 'Rilevazione passata aggiunta allo storico' : 'Valore aggiornato');
    },
  });
}

function historyDialog(ctx, inv) {
  const history = ctx.state.snapshots.filter((s) => s.entityId === inv.id).sort((a, b) => b.date.localeCompare(a.date));
    const modal = openModal({
      title: `Storico · ${inv.name}`,
      body: h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Data'), h('th', { class: 'num' }, 'Capitale'), h('th', { class: 'num' }, 'Valore'), h('th', {}))),
        h('tbody', {}, history.map((s) => h('tr', {},
          h('td', {}, formatDate(s.date)), h('td', { class: 'num' }, formatMoney(s.capitalCents)), h('td', { class: 'num' }, formatMoney(s.valueCents)),
          h('td', { class: 'num' }, history.length > 1 && button('', {
            variant: 'ghost', iconName: 'trash', small: true, title: `Rimuovi rilevazione del ${formatDate(s.date)}`,
            onClick: async () => {
              if (!await confirmDialog({ title: 'Rimuovere la rilevazione?', message: `${formatMoney(s.valueCents)} al ${formatDate(s.date)}.`, confirmLabel: 'Rimuovi' })) return;
              await ctx.repo.deleteSnapshot(s.id);
              modal.close();
            },
          }))))))),
    });
}

async function remove(ctx, inv) {
  const ok = await confirmDialog({
    title: `Eliminare "${inv.name}"?`,
    message: 'L\'investimento e il suo storico saranno rimossi, anche dal grafico del patrimonio.',
    confirmLabel: 'Elimina',
  });
  if (!ok) return;
  await ctx.repo.deleteInvestment(inv.id);
  toast('Investimento eliminato');
}

function distribution(items, ctx) {
  const groups = new Map();
  for (const i of items) {
    const key = groupBy === 'name' ? i.id : i[groupBy];
    const g = groups.get(key) ?? { label: i[groupBy], total: 0 };
    g.total += i.valueCents;
    groups.set(key, g);
  }
  let rows = [...groups.values()].filter((g) => g.total > 0).sort((a, b) => b.total - a.total);
  if (rows.length > 8) rows = [...rows.slice(0, 7), { label: 'Altri', total: sum(rows.slice(7).map((r) => r.total)) }];
  const total = sum(rows.map((r) => r.total));
  rows = rows.map((r, i) => ({ ...r, share: (r.total / total) * 100, color: COLORS[i] }));

  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', { class: 'card-title' }, 'Distribuzione'),
      select('group', [{ value: 'name', label: 'Per strumento' }, { value: 'type', label: 'Per tipologia' }, { value: 'platform', label: 'Per piattaforma' }],
        groupBy, { 'aria-label': 'Raggruppa', onChange: (e) => { groupBy = e.target.value; ctx.refresh(); } })),
    rows.length
      ? h('div', { class: 'donut-layout' },
        h('div', { class: 'donut-box' }, donutChart(rows.map((r) => ({ label: r.label, value: r.total, color: r.color })), 'Distribuzione degli investimenti'),
          h('div', { class: 'donut-center' }, h('span', {}, 'Valore'), h('strong', {}, formatMoney(total)))),
        barList(rows))
      : empty('Nessun valore da rappresentare.'));
}

function quoteLine(inv) {
  const last = buildSeries(inv.tracking).at(-1);
  return `${inv.tracking.symbol} · ${formatQuantity(last.quantity)} quote × ${formatPrice(last.price)}`;
}

function render(container, ctx) {
  const summary = investmentSummary(ctx.state);
  const add = () => button('Aggiungi investimento', { iconName: 'plus', onClick: () => investmentForm(ctx) });
  const addTracked = () => button('Aggiungi ETF con ISIN', { variant: 'primary', iconName: 'search', onClick: () => openTrackedForm(ctx) });
  const hasTracked = summary.items.some((i) => i.tracking);
  mount(container, pageHeader('Investimenti', 'Separati dalla liquidità: a mano o con quotazione di chiusura',
    hasTracked && button('Aggiorna prezzi', {
      iconName: 'refresh',
      onClick: async () => {
        if (!pricesAvailable()) return toast('Disponibile solo nel programma installato sul PC.', 'error');
        if (!ctx.state.settings.apiKey) return toast('Inserisci la chiave EODHD nelle Impostazioni.', 'error');
        const result = await refreshPrices(ctx.repo, { force: true });
        toast(result.error || 'Prezzi aggiornati', result.error ? 'error' : 'success');
      },
    }), add(), addTracked()));
  if (!summary.items.length) {
    mount(container, card(null, empty('Nessun investimento registrato.', addTracked())), importedOperations(ctx));
    return;
  }
  mount(container, planBanners(ctx),
    h('div', { class: 'grid grid-4' },
      stat('Capitale investito', formatMoney(summary.capitalCents)),
      stat('Valore attuale', formatMoney(summary.valueCents)),
      stat('Guadagno / perdita', `${summary.gainCents > 0 ? '+' : ''}${formatMoney(summary.gainCents)}`, { tone: toneOf(summary.gainCents) }),
      stat('Rendimento', summary.gainPct === null ? 'n.d.' : formatPercent(summary.gainPct, { signed: true }),
        { tone: toneOf(summary.gainCents), hint: summary.gainPct === null ? 'Capitale investito pari a zero' : 'Sul capitale investito' })),
    distribution(summary.items, ctx),
    card('I tuoi investimenti', h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Strumento'), h('th', {}, 'Tipologia'), h('th', { class: 'num' }, 'Capitale'),
        h('th', { class: 'num' }, 'Valore'), h('th', { class: 'num' }, 'Guadagno / perdita'), h('th', {}, 'Aggiornato'), h('th', {}))),
      h('tbody', {}, [...summary.items].sort((a, b) => b.valueCents - a.valueCents).map((i) => h('tr', {},
        h('td', {}, h('span', { class: 'cell-main' }, i.name), h('span', { class: 'cell-sub' }, [i.platform, i.notes].filter(Boolean).join(' · ')),
          i.tracking && h('span', { class: 'cell-sub' }, quoteLine(i)),
          i.tracking?.plan && h('span', { class: 'cell-sub' }, `PAC ${formatMoney(i.tracking.plan.amountCents)} · prossima rata ${formatDate(i.tracking.plan.next)}`)),
        h('td', {}, i.type),
        h('td', { class: 'num' }, formatMoney(i.capitalCents)),
        h('td', { class: 'num' }, formatMoney(i.valueCents)),
        h('td', { class: `num ${toneOf(i.gainCents)}` }, gainText(i.gainCents, i.gainPct)),
        h('td', { class: 'muted nowrap' }, formatDate(i.valueDate)),
        h('td', { class: 'num nowrap' },
          i.tracking && button('', { variant: 'ghost', iconName: 'plus', small: true, title: `Aggiungi acquisto di ${i.name}`, onClick: () => openLotForm(ctx, i) }),
          i.tracking && button('', { variant: 'ghost', iconName: 'calendar', small: true, title: `PAC di ${i.name}`, onClick: () => openPlanForm(ctx, i) }),
          button('', { variant: 'ghost', iconName: 'refresh', small: true,
            title: i.tracking ? `Prezzo manuale di ${i.name}` : `Aggiorna valore di ${i.name}`,
            onClick: () => (i.tracking ? openPriceForm(ctx, i) : valueForm(ctx, i)) }),
          button('', { variant: 'ghost', iconName: i.tracking ? 'chart' : 'history', small: true,
            title: i.tracking ? `Andamento di ${i.name}` : `Storico di ${i.name}`,
            onClick: () => (i.tracking ? openTrackedDetail(ctx, i) : historyDialog(ctx, i)) }),
          button('', { variant: 'ghost', iconName: 'pencil', small: true, title: `Modifica ${i.name}`, onClick: () => investmentForm(ctx, i) }),
          button('', { variant: 'ghost', iconName: 'trash', small: true, title: `Elimina ${i.name}`, onClick: () => remove(ctx, i) })))))))),
    importedOperations(ctx),
    notice('Gli investimenti entrano nel patrimonio al valore attuale. Registrare un investimento non crea alcuna spesa; per spostare denaro tra conti usa un trasferimento.'));
}

export default { id: 'investimenti', label: 'Investimenti', icon: 'trending', render };
