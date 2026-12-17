import { h, mount } from '../../ui/dom.js';
import { button, pageHeader, card, stat, empty, transactionTable, barList, dot, toneOf, lookup } from '../../ui/components.js';
import { donutChart, barChart, lineChart } from '../../ui/charts.js';
import { accountsWithBalance, wealth, wealthHistory, totals, byCategory, monthlySeries, change, sortByDateDesc } from '../../core/finance.js';
import { formatMoney, formatSigned, formatPercent, sum } from '../../core/money.js';
import { todayISO, monthKey, addMonths, monthLabel, capitalize, formatDate } from '../../core/dates.js';

let month = null; // mese mostrato nel riepilogo (null = mese corrente)
let withInvestments = true;

/** Testo della variazione delle uscite rispetto al mese precedente. */
function expenseChange(current, previous, prevName) {
  if (!previous.count) return { value: 'n.d.', hint: `Nessun movimento registrato a ${prevName}`, tone: '' };
  const { diff, pct } = change(current.expense, previous.expense);
  return {
    value: formatSigned(diff),
    hint: pct === null
      ? `A ${prevName} nessuna uscita: percentuale non calcolabile`
      : `${formatPercent(pct, { signed: true })} rispetto a ${prevName}`,
    tone: diff > 0 ? 'negative' : diff < 0 ? 'positive' : '',
  };
}

function distribution(state, ctx) {
  const accounts = accountsWithBalance(state);
  const { invested } = wealth(state);
  const items = accounts.filter((a) => a.balanceCents > 0)
    .sort((a, b) => b.balanceCents - a.balanceCents)
    .map((a) => ({ label: a.name, value: a.balanceCents, color: a.color }));
  // oltre 8 fette il grafico non si legge più: i conti minori vengono raggruppati
  if (items.length > 8) {
    const rest = items.splice(7);
    items.push({ label: `Altri ${rest.length} conti`, value: sum(rest.map((i) => i.value)), color: '#94a3b8' });
  }
  if (withInvestments && invested > 0) items.push({ label: 'Investimenti', value: invested, color: '#334155', separate: true });
  const total = sum(items.map((i) => i.value));
  const negative = accounts.filter((a) => a.balanceCents < 0);

  const toggle = h('label', { class: 'check' },
    h('input', { type: 'checkbox', checked: withInvestments, onChange: (e) => { withInvestments = e.target.checked; ctx.refresh(); } }),
    'Includi investimenti');

  return h('section', { class: 'card' },
    h('div', { class: 'card-head' }, h('h2', { class: 'card-title' }, 'Distribuzione del patrimonio'), invested > 0 && toggle),
    total > 0
      ? h('div', { class: 'donut-layout' },
        h('div', { class: 'donut-box' }, donutChart(items, 'Distribuzione del patrimonio per conto'),
          h('div', { class: 'donut-center' }, h('span', {}, withInvestments && invested > 0 ? 'Totale' : 'Nei conti'), h('strong', {}, formatMoney(total)))),
        h('ul', { class: 'legend' }, items.map((i) => h('li', { class: i.separate ? 'separate' : '' },
          h('span', { class: 'tag' }, dot(i.color), i.label),
          h('strong', {}, formatMoney(i.value)),
          h('span', { class: 'muted' }, formatPercent((i.value / total) * 100))))))
      : empty('Aggiungi un conto con saldo positivo per vedere la distribuzione.'),
    negative.length > 0 && h('p', { class: 'hint' },
      `Non inclusi nel grafico (saldo negativo): ${negative.map((a) => `${a.name} ${formatMoney(a.balanceCents)}`).join(', ')}.`));
}

function render(container, ctx) {
  const { state } = ctx;
  const current = monthKey(todayISO());
  const shown = month ?? current;
  const previousKey = addMonths(shown, -1);
  const inMonth = (m) => state.transactions.filter((t) => t.type !== 'transfer' && monthKey(t.date) === m);
  const now = { ...totals(inMonth(shown)), count: inMonth(shown).length };
  const prev = { ...totals(inMonth(previousKey)), count: inMonth(previousKey).length };
  const variation = expenseChange(now, prev, monthLabel(previousKey));
  const w = wealth(state);
  const names = lookup(state);

  const move = (delta) => { const next = addMonths(shown, delta); month = next === current ? null : next; ctx.refresh(); };
  const switcher = h('div', { class: 'month-switch' },
    button('', { variant: 'ghost', iconName: 'prev', title: 'Mese precedente', small: true, onClick: () => move(-1) }),
    h('strong', {}, capitalize(monthLabel(shown))),
    button('', { variant: 'ghost', iconName: 'next', title: 'Mese successivo', small: true, onClick: () => move(1) }));

  const last6 = monthlySeries(state.transactions, addMonths(shown, -5), shown);
  const categories = byCategory(inMonth(shown), 'expense')
    .map((r) => ({ ...r, label: names.category(r.categoryId).name, color: names.category(r.categoryId).color }));
  const history = wealthHistory(state);
  const recent = sortByDateDesc(state.transactions).slice(0, state.settings.recentCount);
  const hasAccounts = state.accounts.some((a) => !a.archived);

  mount(container, 
    pageHeader('Dashboard', `Situazione al ${formatDate(todayISO())}`,
      button('Nuova operazione', { variant: 'primary', iconName: 'plus', onClick: () => ctx.newTransaction() })),
    !hasAccounts && h('div', { class: 'card welcome' },
      h('div', {}, h('h2', {}, 'Inizia dai tuoi conti'),
        h('p', { class: 'muted' }, 'Aggiungi un conto con il suo saldo, poi registra entrate e uscite. Hai già un backup? Importalo dalle Impostazioni.')),
      button('Aggiungi un conto', { variant: 'primary', iconName: 'plus', onClick: () => ctx.navigate('conti') })),
    h('div', { class: 'grid grid-3' },
      stat('Patrimonio complessivo', formatMoney(w.total), { hero: true, hint: 'Liquidità + valore attuale degli investimenti' }),
      stat('Liquidità nei conti', formatMoney(w.liquidity), { hint: 'Saldi inseriti + movimenti registrati dopo' }),
      stat('Investimenti', formatMoney(w.invested), { hint: 'Valore attuale inserito a mano' })),
    h('div', { class: 'section-head' }, h('h2', {}, 'Riepilogo mensile'), switcher),
    shown === current && h('p', { class: 'hint' }, 'Mese in corso: il confronto è con un mese intero.'),
    h('div', { class: 'grid grid-4' },
      stat('Entrate', formatMoney(now.income), { tone: 'positive' }),
      stat('Uscite', formatMoney(now.expense), { tone: 'negative' }),
      stat('Differenza', formatSigned(now.net), { tone: toneOf(now.net), hint: 'Entrate meno uscite' }),
      stat('Variazione uscite', variation.value, { tone: variation.tone, hint: variation.hint })),
    h('div', { class: 'grid grid-2' },
      distribution(state, ctx),
      card(`Spese per categoria · ${monthLabel(shown)}`,
        categories.length ? barList(categories) : empty('Nessuna uscita registrata in questo mese.'))),
    h('div', { class: 'grid grid-2' },
      card('Entrate e uscite · ultimi 6 mesi',
        last6.some((m) => m.count)
          ? barChart(last6.map((m) => monthLabel(m.month, { short: true })), [
            { label: 'Entrate', values: last6.map((m) => m.income), token: '--chart-income' },
            { label: 'Uscite', values: last6.map((m) => m.expense), token: '--chart-expense' },
          ], 'Entrate e uscite mensili')
          : empty('Nessun movimento in questo periodo.')),
      card('Evoluzione del patrimonio',
        history.length >= 2
          ? [lineChart(history.map((p) => formatDate(p.date)), [
            { label: 'Totale', values: history.map((p) => p.total), token: '--series-1' },
            { label: 'Liquidità', values: history.map((p) => p.liquidity), token: '--series-2' },
            { label: 'Investimenti', values: history.map((p) => p.invested), token: '--series-3' },
          ], 'Patrimonio nel tempo'),
          h('p', { class: 'hint' }, 'Basato sui saldi e valori che hai inserito e sui movimenti registrati dopo. Una voce conta dalla data della sua prima rilevazione.')]
          : empty('Servono rilevazioni in almeno due date diverse: aggiorna i saldi nel tempo e il grafico comparirà.'))),
    h('section', { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', { class: 'card-title' }, 'Ultime operazioni'),
        h('a', { href: '#movimenti', class: 'link' }, 'Vedi tutte')),
      recent.length ? transactionTable(recent, state) : empty('Ancora nessuna operazione.', button('Registra la prima', { onClick: () => ctx.newTransaction() }))));
}

export default { id: 'dashboard', label: 'Dashboard', icon: 'dashboard', render };
