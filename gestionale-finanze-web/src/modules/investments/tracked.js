/** Interfaccia per gli strumenti seguiti con ISIN, quote e prezzi. */
import { h, replace } from '../../ui/dom.js';
import { button } from '../../ui/components.js';
import { field, textInput, select, amountInput, dateInput, readDate } from '../../ui/fields.js';
import { formModal, openModal, confirmDialog } from '../../ui/modal.js';
import { lineChart } from '../../ui/charts.js';
import { toast } from '../../ui/toast.js';
import { searchISIN, pricesAvailable } from '../../data/prices.js';
import { refreshPrices } from '../../app/refreshPrices.js';
import { buildSeries, parseQuantity, parsePrice, validISIN, formatPrice, formatQuantity, amountCents, lotCost } from '../../core/tracking.js';
import { parseAmount, formatMoney } from '../../core/money.js';
import { platformInput } from './platform.js';
import { todayISO, formatDate } from '../../core/dates.js';

const asText = (value, scale) => (value ? String(value / scale).replace('.', ',') : '');

function lotFields(preset = {}) {
  const total = h('p', { class: 'hint wide', 'aria-live': 'polite' });
  const quantity = textInput('quantity', asText(preset.quantity, 1_000_000), { inputmode: 'decimal', placeholder: 'es. 1 oppure 2,5' });
  const price = textInput('price', asText(preset.price, 10_000), { inputmode: 'decimal', placeholder: 'es. 47,416' });
  const fees = amountInput('fees', preset.feesCents ?? 0);
  const preview = () => {
    const q = parseQuantity(quantity.value);
    const p = parsePrice(price.value);
    const f = parseAmount(fees.querySelector('input').value || '0');
    total.textContent = q && p && f !== null ? `Totale investito: ${formatMoney(amountCents(q, p) + f)}` : '';
  };
  [quantity, price, fees].forEach((el) => el.addEventListener('input', preview));
  preview();
  return [
    field('Numero di quote', quantity, { name: 'quantity' }),
    field('Prezzo di acquisto per quota (€)', price, { name: 'price' }),
    field('Data di acquisto', dateInput('date', preset.date ?? todayISO()), { name: 'date' }),
    field('Commissioni', fees, { name: 'fees' }),
    total,
  ];
}

const readLot = (form) => ({
  quantity: parseQuantity(form.elements.quantity.value) ?? NaN,
  price: parsePrice(form.elements.price.value) ?? NaN,
  feesCents: parseAmount(form.elements.fees.value || '0') ?? NaN,
  date: readDate(form, 'date'),
});

function afterSave(ctx) {
  refreshPrices(ctx.repo).then(({ error }) => error && toast(`Salvato, ma prezzi non scaricati. ${error}`, 'error'));
}

export function openTrackedForm(ctx) {
  if (!pricesAvailable() || !ctx.state.settings.apiKey) {
    openModal({
      title: 'Quotazioni automatiche', size: 'narrow',
      body: h('p', {}, pricesAvailable()
        ? 'Prima inserisci la tua chiave EODHD nelle Impostazioni.'
        : 'Funzionano solo nel programma installato sul PC. Qui puoi usare "Aggiungi investimento".'),
      footer: (close) => button(pricesAvailable() ? 'Vai alle Impostazioni' : 'Ho capito', {
        variant: 'primary', onClick: () => { close(); if (pricesAvailable()) ctx.navigate('impostazioni'); },
      }),
    });
    return;
  }
  let found = null; // { isin, listings }
  const isin = textInput('isin', '', { maxlength: 12, placeholder: 'es. IE00B4L5Y983' });
  const listing = select('symbol', [{ value: '', label: 'Prima cerca l\'ISIN' }], '');
  const name = textInput('name', '');
  const status = h('p', { class: 'hint wide', 'aria-live': 'polite' });
  const search = button('Cerca', {
    iconName: 'search',
    onClick: async () => {
      const code = isin.value.trim().toUpperCase();
      found = null;
      if (!validISIN(code)) { status.textContent = 'ISIN non valido: sono 12 caratteri, controlla di averlo copiato bene.'; return; }
      status.textContent = 'Ricerca in corso…';
      search.disabled = true;
      try {
        const listings = await searchISIN(code, ctx.state.settings.apiKey);
        if (!listings.length) { status.textContent = 'Nessuna quotazione in euro trovata per questo ISIN.'; return; }
        found = { isin: code, listings };
        replace(listing, listings.map((l) => h('option', { value: l.symbol },
          `${l.exchange} · ${l.symbol} · chiusura ${l.previousClose.toLocaleString('it-IT')} € del ${formatDate(l.previousCloseDate)}`)));
        name.value = listings[0].name;
        status.textContent = 'Scegli la borsa su cui hai comprato (la vedi nel tuo broker).';
      } catch (error) {
        status.textContent = error.message;
      } finally {
        search.disabled = false;
      }
    },
  });
  isin.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); search.click(); } });

  formModal({
    title: 'Aggiungi ETF con ISIN',
    fields: [
      field('ISIN', isin, { name: 'isin' }),
      h('div', { class: 'field' }, h('span', { class: 'label' }, ' '), search),
      status,
      field('Quotazione in euro', listing, { name: 'symbol', wide: true }),
      field('Nome', name, { name: 'name', wide: true }),
      field('Tipologia', select('type', ['ETF', 'Azioni', 'Obbligazioni', 'Altro'], 'ETF'), { name: 'type' }),
      field('Piattaforma o intermediario', platformInput(ctx.state), { name: 'platform' }),
      ...lotFields(),
    ],
    async onSubmit(form) {
      const el = form.elements;
      const sameISIN = found && found.isin === isin.value.trim().toUpperCase();
      await ctx.repo.addTrackedInvestment(
        { name: el.name.value, type: el.type.value, platform: el.platform.value, notes: '' },
        { isin: sameISIN ? found.isin : '', symbol: sameISIN ? listing.value : '' },
        readLot(form));
      toast('Investimento aggiunto');
      afterSave(ctx);
    },
  });
}

export function openLotForm(ctx, inv) {
  formModal({
    title: `Nuovo acquisto · ${inv.name}`,
    fields: lotFields(),
    async onSubmit(form) {
      await ctx.repo.addLot(inv.id, readLot(form));
      toast('Acquisto registrato');
      afterSave(ctx);
    },
  });
}

export function openInstalmentForm(ctx, inv, proposal) {
  const { plan } = inv.tracking;
  formModal({
    title: `Rata PAC · ${inv.name}`,
    submitLabel: 'Registra',
    fields: [
      h('p', { class: 'hint wide' }, 'Valori stimati dalla quotazione: correggi quote, prezzo e data con quelli effettivi della tua banca.'),
      ...lotFields({ ...proposal, feesCents: plan.feesCents, date: plan.next }),
    ],
    async onSubmit(form) {
      await ctx.repo.closePlanInstalment(inv.id, plan.next, readLot(form));
      toast('Rata registrata');
      afterSave(ctx);
    },
  });
}

export function openPriceForm(ctx, inv) {
  formModal({
    title: `Prezzo manuale · ${inv.name}`,
    size: 'narrow',
    fields: [
      field('Prezzo per quota (€)', textInput('price', '', { inputmode: 'decimal', placeholder: 'es. 47,416' }), { name: 'price', wide: true }),
      field('Data del prezzo', dateInput('date', todayISO()), { name: 'date', wide: true }),
      h('p', { class: 'hint wide' }, 'Utile se il servizio non è disponibile. Una quotazione scaricata per la stessa data lo sostituisce.'),
    ],
    async onSubmit(form) {
      await ctx.repo.setManualPrice(inv.id, { price: parsePrice(form.elements.price.value) ?? NaN, date: readDate(form, 'date') });
      toast('Prezzo salvato');
    },
  });
}

export function openTrackedDetail(ctx, inv) {
  const series = buildSeries(inv.tracking);
  const modal = openModal({
    title: inv.name,
    body: [
      h('p', { class: 'muted' }, `ISIN ${inv.tracking.isin} · ${inv.tracking.symbol} · ultimo prezzo ${formatPrice(series.at(-1).price)} del ${formatDate(series.at(-1).date)}`),
      series.length >= 2
        ? lineChart(series.map((p) => formatDate(p.date)), [
          { label: 'Prezzo per quota', values: series.map((p) => Math.round(p.price / 100)), token: '--series-1' },
        ], `Andamento del prezzo di ${inv.name}`, { fromZero: false })
        : h('p', { class: 'hint' }, 'Il grafico compare quando ci sono prezzi di almeno due giorni.'),
      h('div', { class: 'table-wrap scroll' }, h('table', { class: 'table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Acquisto'), h('th', { class: 'num' }, 'Quote'), h('th', { class: 'num' }, 'Prezzo'), h('th', { class: 'num' }, 'Costo totale'), h('th', {}))),
        h('tbody', {}, [...inv.tracking.lots].sort((a, b) => b.date.localeCompare(a.date)).map((lot) => h('tr', {},
          h('td', {}, formatDate(lot.date)), h('td', { class: 'num' }, formatQuantity(lot.quantity)),
          h('td', { class: 'num' }, formatPrice(lot.price)), h('td', { class: 'num' }, formatMoney(lotCost(lot))),
          h('td', { class: 'num' }, inv.tracking.lots.length > 1 && button('', {
            variant: 'ghost', iconName: 'trash', small: true, title: `Rimuovi acquisto del ${formatDate(lot.date)}`,
            onClick: async () => {
              if (!await confirmDialog({ title: 'Rimuovere l\'acquisto?', message: `${formatQuantity(lot.quantity)} quote del ${formatDate(lot.date)}.`, confirmLabel: 'Rimuovi' })) return;
              await ctx.repo.removeLot(inv.id, lot.id);
              modal.close();
            },
          }))))))),
    ],
  });
}
