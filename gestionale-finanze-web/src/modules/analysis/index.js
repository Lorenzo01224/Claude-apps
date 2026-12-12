import { h, replace, mount } from '../../ui/dom.js';
import { pageHeader, card, stat, empty, barList, toneOf, lookup, notice } from '../../ui/components.js';
import { field, select, dateInput } from '../../ui/fields.js';
import { barChart, lineChart } from '../../ui/charts.js';
import { filterTransactions, totals, byCategory, monthlySeries, compareMonths, change } from '../../core/finance.js';
import { formatMoney, formatSigned, formatPercent } from '../../core/money.js';
import { todayISO, monthKey, addMonths, monthLabel, lastDayOfMonth, capitalize, formatDate } from '../../core/dates.js';
import { savingsRate, topMerchants, detectRecurring, categoryAverages, monthForecast } from '../../core/insights.js';
import { dot } from '../../ui/components.js';

const f = { period: 'all', month: '', year: '', from: '', to: '', accountId: '', categoryId: '' };
const cmp = { a: '', b: '' };
const avgState = { month: '' };
const rate = (r) => (r === null ? 'n.d.' : formatPercent(r));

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
  if (!months.includes(avgState.month) || avgState.month > currentMonth) avgState.month = currentMonth;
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
  const recurringBox = h('div', { class: 'stack' });
  const averageBox = h('div', {});

  const scoped = () => filterTransactions(flows, { accountId: f.accountId, categoryId: f.categoryId });

  function update() {
    const r = range();
    if (r.from && r.to && r.from > r.to) {
      replace(results, notice('La data iniziale è successiva a quella finale.', 'warning'));
    } else {
      drawResults(filterTransactions(scoped(), r), r);
    }
    drawComparison();
    drawRecurring();
    drawAverages();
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
      h('div', { class: 'grid grid-4' },
        stat('Entrate', formatMoney(sums.income), { tone: 'positive', hint: `${sums.incomeCount} movimenti` }),
        stat('Uscite', formatMoney(sums.expense), { tone: 'negative', hint: `${sums.expenseCount} movimenti` }),
        stat('Differenza', formatSigned(sums.net), { tone: toneOf(sums.net), hint: 'Entrate meno uscite' }),
        stat('Tasso di risparmio', rate(savingsRate(sums.income, sums.expense)), {
          tone: toneOf(sums.net), hint: sums.income ? 'Quota delle entrate non spesa' : 'Nessuna entrata nel periodo',
        })),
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
        trend('Andamento delle uscite', 'expense', '--chart-expense', 'Uscite')),
      card('Tasso di risparmio mese per mese', series.filter((m) => m.income > 0).length >= 2
        ? lineChart(labels, [{ label: 'Tasso di risparmio', values: series.map((m) => savingsRate(m.income, m.expense)), token: '--series-1' }], 'Tasso di risparmio mese per mese', { percent: true })
        : empty('Servono almeno due mesi con entrate per mostrare un andamento.')),
      merchantsCard(list));
  }

  function merchantsCard(list) {
    const top = topMerchants(list, 10);
    return card('Dove spendi di più', top.length
      ? h('div', { class: 'table-wrap scroll' }, h('table', { class: 'table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Beneficiario'), h('th', {}, 'Categoria'), h('th', { class: 'num' }, 'Pagamenti'),
          h('th', { class: 'num' }, 'Media'), h('th', { class: 'num' }, 'Totale'), h('th', { class: 'num' }, 'Quota'))),
        h('tbody', {}, top.map((m) => h('tr', {},
          h('td', {}, m.label),
          h('td', {}, h('span', { class: 'tag' }, dot(names.category(m.categoryId).color), names.category(m.categoryId).name)),
          h('td', { class: 'num' }, String(m.count)),
          h('td', { class: 'num' }, formatMoney(m.average)),
          h('td', { class: 'num strong' }, formatMoney(m.total)),
          h('td', { class: 'num muted' }, formatPercent(m.share)))))))
      : empty('Nessuna uscita nel periodo.'));
  }

  function drawRecurring() {
    const all = detectRecurring(scoped(), todayISO());
    const active = all.filter((r) => r.active);
    const stopped = all.filter((r) => !r.active);
    const freq = { monthly: 'Mensile', annual: 'Annuale' };
    const table = (rows, withNext) => h('div', { class: 'table-wrap scroll' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Beneficiario'), h('th', {}, 'Categoria'), h('th', {}, 'Frequenza'),
        h('th', { class: 'num' }, 'Importo tipico'), h('th', {}, 'Ultimo'), withNext && h('th', {}, 'Prossimo atteso'), h('th', { class: 'num' }, 'Costo annuo'))),
      h('tbody', {}, rows.map((r) => h('tr', {},
        h('td', {}, r.label, h('div', { class: 'cell-sub muted' }, `${r.count} pagamenti dal ${formatDate(r.first)}`)),
        h('td', {}, h('span', { class: 'tag' }, dot(names.category(r.categoryId).color), names.category(r.categoryId).name)),
        h('td', {}, freq[r.frequency]),
        h('td', { class: 'num' }, `${r.variable ? 'circa ' : ''}${formatMoney(r.amountCents)}`),
        h('td', {}, formatDate(r.last)),
        withNext && h('td', {}, formatDate(r.next)),
        h('td', { class: 'num strong' }, formatMoney(r.annualCents)))))));
    replace(recurringBox,
      h('div', { class: 'grid grid-3' },
        stat('Spese ricorrenti attive', String(active.length), { hint: active.length ? `${active.filter((r) => r.frequency === 'monthly').length} mensili, ${active.filter((r) => r.frequency === 'annual').length} annuali` : 'Nessuna trovata' }),
        stat('Costo mensile delle ricorrenti', formatMoney(active.reduce((a, r) => a + r.monthlyCents, 0)), { tone: 'negative' }),
        stat('Costo annuo delle ricorrenti', formatMoney(active.reduce((a, r) => a + r.annualCents, 0)), { tone: 'negative' })),
      card('Spese ricorrenti e abbonamenti',
        h('p', { class: 'hint' }, 'Calcolate su tutto lo storico (rispettano i filtri Conto e Categoria, non il periodo).'),
        active.length ? table(active, true) : empty('Nessuna spesa ricorrente riconosciuta. Servono almeno 3 pagamenti mensili (o 2 annuali) allo stesso beneficiario con importi simili.'),
        stopped.length > 0 && h('details', { class: 'more' },
          h('summary', {}, `Non più attive (${stopped.length}): il pagamento atteso non è arrivato`),
          table(stopped, false))));
  }

  function drawAverages() {
    const list = scoped();
    const today = todayISO();
    const avg = categoryAverages(list, avgState.month);
    const fc = monthForecast(list, avgState.month, today, { averages: avg });
    const live = avgState.month === currentMonth;
    const ids = [...new Set([...avg.byCategory.keys(), ...(fc ? [...fc.byCategory.keys()] : [])])];
    const rows = ids.map((id) => {
      const value = fc?.byCategory.get(id)?.projected ?? 0;
      const usual = avg.byCategory.get(id) ?? 0;
      return { id, value, usual, d: change(value, usual) };
    }).filter((r) => r.value || r.usual).sort((a, b) => b.d.diff - a.d.diff);
    const tagOf = (r) => {
      if (r.usual === 0) return h('span', { class: 'badge' }, 'Nuova');
      if (r.d.pct >= 25 && r.d.diff >= 2000) return h('span', { class: 'badge over' }, 'Sopra la media');
      if (r.d.pct <= -25 && -r.d.diff >= 2000) return h('span', { class: 'badge ok' }, 'Sotto la media');
      return h('span', { class: 'badge' }, 'Nella media');
    };
    const totalNow = rows.reduce((a, r) => a + r.value, 0);
    const totalAvg = rows.reduce((a, r) => a + r.usual, 0);
    replace(averageBox,
      h('div', { class: 'filters' }, field('Mese', select('avgMonth', monthOptions.filter((o) => o.value <= currentMonth), avgState.month, {
        onChange: (e) => { avgState.month = e.target.value; drawAverages(); },
      }))),
      !avg.months
        ? empty('Serve almeno un mese intero di dati prima del mese scelto per calcolare una media.')
        : [h('p', { class: 'hint' }, `Media dei ${avg.months === 1 ? 'mese precedente' : `${avg.months} mesi precedenti`}.${live ? ' Mese in corso: per questo mese è usata la previsione di fine mese.' : ''}`),
          h('div', { class: 'table-wrap scroll' }, h('table', { class: 'table' },
            h('thead', {}, h('tr', {}, h('th', {}, 'Categoria'), h('th', { class: 'num' }, 'Media mensile'),
              h('th', { class: 'num' }, live ? 'Previsione del mese' : 'Speso nel mese'), h('th', { class: 'num' }, 'Differenza'), h('th', {}, ''))),
            h('tbody', {},
              rows.map((r) => h('tr', {},
                h('td', {}, h('span', { class: 'tag' }, dot(names.category(r.id).color), names.category(r.id).name)),
                h('td', { class: 'num' }, formatMoney(r.usual)),
                h('td', { class: 'num' }, formatMoney(r.value), live && fc.byCategory.get(r.id)?.spent !== r.value
                  ? h('div', { class: 'cell-sub muted' }, `finora ${formatMoney(fc.byCategory.get(r.id)?.spent ?? 0)}`) : null),
                h('td', { class: `num ${r.d.diff > 0 ? 'negative' : r.d.diff < 0 ? 'positive' : ''}` }, delta(r.d)),
                h('td', {}, tagOf(r)))),
              h('tr', { class: 'strong' }, h('td', {}, 'Totale uscite'), h('td', { class: 'num' }, formatMoney(totalAvg)),
                h('td', { class: 'num' }, formatMoney(totalNow)), h('td', { class: 'num' }, delta(change(totalNow, totalAvg))), h('td', {})))))]);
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
      comparison),
    recurringBox,
    card('Spesa rispetto alla tua media',
      h('p', { class: 'hint' }, 'Rispetta i filtri Conto e Categoria, non il periodo.'),
      averageBox));
  drawPeriod();
  update();
}

export default { id: 'analisi', label: 'Analisi', icon: 'chart', render };
