import { h, replace, mount } from '../../ui/dom.js';
import { pageHeader, card, stat, empty, barList, toneOf, lookup, notice } from '../../ui/components.js';
import { field, select, dateInput } from '../../ui/fields.js';
import { barChart, lineChart } from '../../ui/charts.js';
import { filterTransactions, totals, byCategory, monthlySeries, compareMonths, change } from '../../core/finance.js';
import { formatMoney, formatSigned, formatPercent } from '../../core/money.js';
import { todayISO, monthKey, addMonths, monthLabel, lastDayOfMonth, capitalize } from '../../core/dates.js';

const f = { period: 'all', month: '', year: '', from: '', to: '', accountId: '', categoryId: '' };
const cmp = { a: '', b: '' };

function range() {
  if (f.period === 'month') return { from: `${f.month}-01`, to: lastDayOfMonth(f.month) };
  if (f.period === 'year') return { from: `${f.year}-01-01`, to: `${f.year}-12-31` };
  if (f.period === 'range') return { from: f.from, to: f.to };
  return {};
}

const delta = (d) => (d.pct === null ? `${formatSigned(d.diff)} (n.d.)` : `${formatSigned(d.diff)} (${formatPercent(d.pct, { signed: true })})`);

function render(container, ctx) {
  const { state } = ctx;
  const names = lookup(state);
  const flows = state.transactions.filter((t) => t.type !== 'transfer');
  const currentMonth = monthKey(todayISO());
  const months = [...new Set([...flows.map((t) => monthKey(t.date)), currentMonth, addMonths(currentMonth, -1)])].sort().reverse();
  const years = [...new Set(months.map((m) => m.slice(0, 4)))];
  if (!months.includes(f.month)) f.month = currentMonth;
  if (!years.includes(f.year)) f.year = currentMonth.slice(0, 4);
  if (!months.includes(cmp.b)) cmp.b = currentMonth;
  if (!months.includes(cmp.a)) cmp.a = addMonths(currentMonth, -1);
  if (!state.accounts.some((a) => a.id === f.accountId)) f.accountId = '';
  if (!state.categories.some((c) => c.id === f.categoryId)) f.categoryId = '';

  mount(container, pageHeader('Analisi', 'Solo movimenti registrati; i trasferimenti sono sempre esclusi'));
  if (!flows.length) {
    mount(container, card(null, empty('Registra qualche entrata o uscita per vedere le statistiche.')));
    return;
  }

  const monthOptions = months.map((m) => ({ value: m, label: capitalize(monthLabel(m)) }));
  const choose = (key, options, after) => select(key, options, f[key], {
    onChange: (e) => { f[key] = e.target.value; after ? after() : update(); },
  });
  const periodBox = h('div', { class: 'filter-group' });
  const drawPeriod = () => replace(periodBox,
    f.period === 'month' && field('Mese', choose('month', monthOptions)),
    f.period === 'year' && field('Anno', choose('year', years)),
    f.period === 'range' && ['from', 'to'].map((key) => field(key === 'from' ? 'Dal' : 'Al', dateInput(key, f[key], {
      onChange: (iso, input) => { input.classList.toggle('bad', Boolean(input.value) && !iso); f[key] = iso ?? ''; update(); },
    }))));

  const results = h('div', { class: 'stack' });
  const comparison = h('div', {});

  const scoped = () => filterTransactions(flows, { accountId: f.accountId, categoryId: f.categoryId });

  function update() {
    const r = range();
    if (r.from && r.to && r.from > r.to) {
      replace(results, notice('La data iniziale è successiva a quella finale.', 'warning'));
    } else {
      drawResults(filterTransactions(scoped(), r), r);
    }
    drawComparison();
  }

  function drawResults(list, r) {
    if (!list.length) {
      replace(results, card(null, empty('Nessun movimento per i filtri selezionati: nessuna statistica da calcolare.')));
      return;
    }
    const sums = totals(list);
    const rows = (type) => byCategory(list, type).map((x) => ({ ...x, label: names.category(x.categoryId).name, color: names.category(x.categoryId).color }));
    const spend = rows('expense');
    const gain = rows('income');
    const dates = list.map((t) => t.date).sort();
    const from = r.from ? monthKey(r.from) : monthKey(dates[0]);
    const to = r.to ? monthKey(r.to) : monthKey(dates.at(-1));
    // un anno o un intervallo si fermano al mese corrente se non ci sono dati successivi
    const cap = [monthKey(dates.at(-1)), currentMonth].sort().at(-1);
    const series = monthlySeries(list, from, to < cap ? to : cap);
    const worst = series.filter((m) => m.expense > 0).sort((a, b) => b.expense - a.expense)[0];
    const labels = series.map((m) => monthLabel(m.month, { short: true }));
    const trend = (title, key, token, label) => card(title, series.length >= 2
      ? lineChart(labels, [{ label, values: series.map((m) => m[key]), token }], title)
      : empty('Serve più di un mese di dati per mostrare un andamento.'));

    replace(results,
      h('div', { class: 'grid grid-3' },
        stat('Entrate', formatMoney(sums.income), { tone: 'positive', hint: `${sums.incomeCount} movimenti` }),
        stat('Uscite', formatMoney(sums.expense), { tone: 'negative', hint: `${sums.expenseCount} movimenti` }),
        stat('Differenza', formatSigned(sums.net), { tone: toneOf(sums.net), hint: 'Entrate meno uscite' })),
      h('div', { class: 'grid grid-2' },
        stat('Categoria con maggiore spesa', spend[0]?.label ?? 'n.d.', { hint: spend[0] ? `${formatMoney(spend[0].total)} · ${formatPercent(spend[0].share)} delle uscite` : 'Nessuna uscita' }),
        stat('Mese con maggiore spesa', worst ? capitalize(monthLabel(worst.month)) : 'n.d.', {
          hint: worst ? `${formatMoney(worst.expense)}${series.filter((m) => m.expense > 0).length === 1 ? ' · unico mese con uscite' : ''}` : 'Nessuna uscita',
        })),
      h('div', { class: 'grid grid-2' },
        card('Spese per categoria', spend.length ? barList(spend) : empty('Nessuna uscita nel periodo.')),
        card('Entrate per categoria', gain.length ? barList(gain) : empty('Nessuna entrata nel periodo.'))),
      card('Entrate e uscite per mese',
        barChart(labels, [
          { label: 'Entrate', values: series.map((m) => m.income), token: '--chart-income' },
          { label: 'Uscite', values: series.map((m) => m.expense), token: '--chart-expense' },
        ], 'Entrate e uscite per mese'),
        h('div', { class: 'table-wrap scroll' }, h('table', { class: 'table' },
          h('thead', {}, h('tr', {}, h('th', {}, 'Mese'), h('th', { class: 'num' }, 'Entrate'), h('th', { class: 'num' }, 'Uscite'), h('th', { class: 'num' }, 'Differenza'))),
          h('tbody', {}, [...series].reverse().map((m) => h('tr', {},
            h('td', {}, capitalize(monthLabel(m.month))),
            m.count
              ? [h('td', { class: 'num' }, formatMoney(m.income)), h('td', { class: 'num' }, formatMoney(m.expense)), h('td', { class: `num ${toneOf(m.net)}` }, formatSigned(m.net))]
              : h('td', { class: 'num muted', colspan: 3 }, 'nessun movimento'))))))),
      h('div', { class: 'grid grid-2' },
        trend('Andamento delle entrate', 'income', '--chart-income', 'Entrate'),
        trend('Andamento delle uscite', 'expense', '--chart-expense', 'Uscite')));
  }

  function drawComparison() {
    const c = compareMonths(scoped(), cmp.a, cmp.b);
    const a = capitalize(monthLabel(cmp.a));
    const b = capitalize(monthLabel(cmp.b));
    const missing = [!c.hasA && a, !c.hasB && b].filter(Boolean);
    if (cmp.a === cmp.b) return replace(comparison, empty('Scegli due mesi diversi.'));
    if (missing.length) return replace(comparison, empty(`Confronto non disponibile: nessun movimento in ${[...new Set(missing)].join(' e ')}.`));
    const row = (label, x, y, goodWhenUp, extra = {}) => {
      const d = change(y, x);
      const tone = d.diff === 0 ? '' : (d.diff > 0) === goodWhenUp ? 'positive' : 'negative';
      return h('tr', extra, h('td', {}, label), h('td', { class: 'num' }, formatMoney(x)), h('td', { class: 'num' }, formatMoney(y)), h('td', { class: `num ${tone}` }, delta(d)));
    };
    replace(comparison,
      (cmp.a === currentMonth || cmp.b === currentMonth) && h('p', { class: 'hint' }, `${capitalize(monthLabel(currentMonth))} è ancora in corso: i suoi totali sono parziali.`),
      h('div', { class: 'table-wrap' }, h('table', { class: 'table', id: 'comparison' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Voce'), h('th', { class: 'num' }, a), h('th', { class: 'num' }, b), h('th', { class: 'num' }, 'Variazione (B su A)'))),
        h('tbody', {},
          row('Entrate', c.a.income, c.b.income, true, { class: 'strong' }),
          row('Uscite', c.a.expense, c.b.expense, false, { class: 'strong' }),
          row('Differenza', c.a.net, c.b.net, true, { class: 'strong' }),
          c.categories.map((x) => row(`Uscite · ${names.category(x.categoryId).name}`, x.a, x.b, false))))),
      h('p', { class: 'hint' }, '"n.d." indica una percentuale non calcolabile perché il valore di partenza è zero.'));
  }

  const bar = h('div', { class: 'filters' },
    field('Periodo', choose('period', [
      { value: 'all', label: 'Tutto lo storico' }, { value: 'month', label: 'Mese' },
      { value: 'year', label: 'Anno' }, { value: 'range', label: 'Intervallo di date' },
    ], () => { drawPeriod(); update(); })),
    periodBox,
    field('Conto', choose('accountId', [{ value: '', label: 'Tutti' }, ...state.accounts.map((a) => ({ value: a.id, label: a.name + (a.archived ? ' (eliminato)' : '') }))])),
    field('Categoria', choose('categoryId', [{ value: '', label: 'Tutte' }, ...state.categories.map((c) => ({ value: c.id, label: c.name }))])));

  const pickMonth = (key, label) => field(label, select(key, monthOptions, cmp[key], { onChange: (e) => { cmp[key] = e.target.value; drawComparison(); } }));

  mount(container, card(null, bar), results,
    card('Confronto tra mesi',
      h('div', { class: 'filters' }, pickMonth('a', 'Mese A'), pickMonth('b', 'Mese B')),
      h('p', { class: 'hint' }, 'Il confronto rispetta i filtri Conto e Categoria, non il periodo.'),
      comparison));
  drawPeriod();
  update();
}

export default { id: 'analisi', label: 'Analisi', icon: 'chart', render };
