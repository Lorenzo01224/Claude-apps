/** Budget mensili per categoria, con previsione di fine mese. */
import { h, mount } from '../../ui/dom.js';
import { button, pageHeader, card, stat, empty, dot, lookup, toneOf, notice } from '../../ui/components.js';
import { field, select, amountInput, readAmount } from '../../ui/fields.js';
import { formModal } from '../../ui/modal.js';
import { toast } from '../../ui/toast.js';
import { detectRecurring, categoryAverages, monthForecast, budgetStatus } from '../../core/insights.js';
import { formatMoney, formatSigned, formatPercent, sum } from '../../core/money.js';
import { todayISO, monthKey, addMonths, monthLabel, capitalize, formatDate } from '../../core/dates.js';

let month = null; // null = mese corrente

const LEVELS = { ok: 'In linea', near: 'Quasi al limite', risk: 'A rischio', over: 'Superato' };

/** Finestra per fissare o cambiare il budget di una categoria. */
export function budgetForm(ctx, categoryId) {
  const { state } = ctx;
  const expense = state.categories.filter((c) => c.type === 'expense').sort((a, b) => a.name.localeCompare(b.name, 'it'));
  const current = monthKey(todayISO());
  const avg = categoryAverages(state.transactions, current);
  const chosen = categoryId ?? expense.find((c) => !state.settings.budgets[c.id])?.id ?? expense[0]?.id;
  const hint = h('p', { class: 'hint' });
  const describe = (id) => {
    const value = avg.byCategory.get(id) ?? 0;
    hint.textContent = avg.months
      ? `Media degli ultimi ${avg.months === 1 ? 'mese' : `${avg.months} mesi`}: ${formatMoney(value)} al mese. Scrivi 0 per togliere il budget.`
      : 'Scrivi 0 per togliere il budget.';
  };
  describe(chosen);
  formModal({
    title: categoryId ? `Budget: ${lookup(state).category(categoryId).name}` : 'Imposta un budget',
    size: 'narrow',
    fields: [
      !categoryId && field('Categoria', select('categoryId', expense.map((c) => ({ value: c.id, label: c.name + (state.settings.budgets[c.id] ? ' (ha già un budget)' : '') })), chosen,
        { onChange: (e) => describe(e.target.value) }), { name: 'categoryId', wide: true }),
      field('Tetto di spesa mensile', amountInput('amount', state.settings.budgets[chosen] ?? null), { name: 'amount', wide: true }),
      h('div', { class: 'wide' }, hint),
    ],
    async onSubmit(form) {
      const id = categoryId ?? form.elements.categoryId.value;
      const raw = form.elements.amount.value.trim();
      const cents = raw === '' ? 0 : readAmount(form, 'amount');
      await ctx.repo.setBudget(id, cents);
      toast(cents > 0 ? 'Budget salvato' : 'Budget tolto');
    },
  });
}

function render(container, ctx) {
  const { state } = ctx;
  const names = lookup(state);
  const today = todayISO();
  const current = monthKey(today);
  const shown = month ?? current;
  const recurring = detectRecurring(state.transactions, today);
  const averages = categoryAverages(state.transactions, shown);
  const forecast = monthForecast(state.transactions, shown, today, { recurring, averages });
  const rows = budgetStatus(state.settings.budgets, forecast);
  const limit = sum(rows.map((r) => r.limit));
  const spent = sum(rows.map((r) => r.spent));

  const move = (delta) => { const next = addMonths(shown, delta); month = next === current ? null : next; ctx.refresh(); };
  const switcher = h('div', { class: 'month-switch' },
    button('', { variant: 'ghost', iconName: 'prev', title: 'Mese precedente', small: true, onClick: () => move(-1) }),
    h('strong', {}, capitalize(monthLabel(shown))),
    button('', { variant: 'ghost', iconName: 'next', title: 'Mese successivo', small: true, disabled: shown >= current, onClick: () => move(1) }));

  const budgetRow = (r) => {
    const c = names.category(r.categoryId);
    return h('li', {},
      h('div', { class: 'budget-head' },
        h('span', { class: 'tag' }, dot(c.color), h('strong', {}, c.name)),
        h('span', { class: 'actions' },
          h('span', { class: `badge ${r.level}` }, forecast.complete && r.level === 'risk' ? LEVELS.ok : LEVELS[r.level]),
          button('', { variant: 'ghost', iconName: 'pencil', small: true, title: `Modifica il budget di ${c.name}`, onClick: () => budgetForm(ctx, r.categoryId) }))),
      h('div', { class: 'budget-track', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(Math.min(r.usedPct, 100)), 'aria-label': `${c.name}: speso ${formatPercent(r.usedPct)} del budget` },
        h('div', { class: `budget-fill ${r.level}`, style: `width:${Math.min(r.usedPct, 100)}%` })),
      h('div', { class: 'budget-sub' },
        h('span', {}, `${formatMoney(r.spent)} di ${formatMoney(r.limit)} (${formatPercent(r.usedPct)})`),
        h('span', { class: r.remaining < 0 ? 'negative' : '' },
          r.remaining >= 0 ? `Rimangono ${formatMoney(r.remaining)}` : `Superato di ${formatMoney(-r.remaining)}`,
          !forecast.complete && ` · previsione ${formatMoney(r.projected)}`)));
  };

  const unbudgeted = state.categories
    .filter((c) => c.type === 'expense' && !state.settings.budgets[c.id])
    .map((c) => ({ c, spent: forecast?.byCategory.get(c.id)?.spent ?? 0, avg: averages.byCategory.get(c.id) ?? 0 }))
    .filter((x) => x.spent > 0 || x.avg > 0)
    .sort((a, b) => b.spent - a.spent || b.avg - a.avg);

  const upcoming = forecast && !forecast.complete ? forecast.upcomingItems : [];

  mount(container,
    pageHeader('Budget', 'Tetti di spesa mensili per categoria',
      button('Imposta un budget', { variant: 'primary', iconName: 'plus', onClick: () => budgetForm(ctx) })),
    h('div', { class: 'section-head' }, h('h2', {}, 'Riepilogo'), switcher),
    shown === current && h('p', { class: 'hint' }, `Mese in corso: giorno ${forecast.elapsed} di ${forecast.daysIn}.`),
    h('div', { class: 'grid grid-4' },
      stat('Budget del mese', rows.length ? formatMoney(limit) : 'n.d.', { hint: rows.length ? `${rows.length} ${rows.length === 1 ? 'categoria' : 'categorie'}` : 'Nessun budget fissato' }),
      stat('Speso nelle categorie con budget', formatMoney(spent), { tone: spent > limit && rows.length ? 'negative' : '', hint: rows.length ? `${formatPercent(limit ? (spent / limit) * 100 : 0)} del budget` : '' }),
      stat('Rimane nel budget', rows.length ? formatSigned(limit - spent) : 'n.d.', { tone: rows.length ? toneOf(limit - spent) : '', hint: 'Budget meno speso' }),
      stat('Previsione di fine mese', formatMoney(forecast.projected), {
        hint: forecast.complete ? `Mese concluso: uscite effettive` : `Uscite totali stimate · finora ${formatMoney(forecast.spent)}`,
      })),
    card('Budget per categoria',
      rows.length
        ? [h('ul', { class: 'budget-list' }, rows.map(budgetRow)),
          rows.some((r) => r.level === 'risk' || r.level === 'over') && !forecast.complete
          && notice(`Attenzione: ${rows.filter((r) => r.level === 'over').length} superati e ${rows.filter((r) => r.level === 'risk').length} a rischio di superamento entro fine mese.`, 'warning')]
        : empty('Non hai ancora fissato nessun budget. Scegli una categoria e un tetto mensile: qui vedrai quanto hai speso e quanto ti resta.',
          button('Imposta il primo budget', { iconName: 'plus', onClick: () => budgetForm(ctx) }))),
    upcoming.length > 0 && card('Spese ricorrenti in arrivo',
      h('p', { class: 'muted' }, 'Pagamenti ricorrenti non ancora addebitati questo mese, già inclusi nella previsione.'),
      h('ul', { class: 'rows' }, upcoming.map((r) => h('li', {},
        h('span', { class: 'tag' }, dot(names.category(r.categoryId).color), r.label),
        h('span', {}, h('strong', {}, `${r.variable ? 'circa ' : ''}${formatMoney(r.amountCents)}`), h('span', { class: 'muted' }, ` · atteso il ${formatDate(r.next)}`)))))),
    card('Categorie senza budget',
      unbudgeted.length
        ? h('ul', { class: 'rows' }, unbudgeted.map((x) => h('li', {},
          h('span', { class: 'tag' }, dot(x.c.color), x.c.name),
          h('span', { class: 'actions' },
            h('span', {}, h('strong', {}, formatMoney(x.spent)), h('span', { class: 'muted' }, averages.months ? ` · media ${formatMoney(x.avg)}/mese` : '')),
            button('Imposta', { small: true, onClick: () => budgetForm(ctx, x.c.id) })))))
        : empty('Tutte le categorie con spese hanno un budget.')));
}

export default { id: 'budget', label: 'Budget', icon: 'target', render };
