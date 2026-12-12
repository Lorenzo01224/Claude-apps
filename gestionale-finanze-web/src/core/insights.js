/**
 * Analisi delle spese: funzioni pure, senza DOM né database.
 * Budget, regole di categorizzazione, spese ricorrenti, tasso di risparmio,
 * beneficiari, confronto con la media e previsione di fine mese.
 *
 * Tutte lavorano solo su entrate e uscite: i trasferimenti sono sempre esclusi.
 */
import { monthKey, addMonths, lastDayOfMonth, monthRange } from './dates.js';
import { sum } from './money.js';

const DAY = 86_400_000;
const toTime = (iso) => Date.parse(`${iso}T00:00:00Z`);
const daysBetween = (a, b) => Math.round((toTime(b) - toTime(a)) / DAY);
const median = (values) => {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
};
const expensesOf = (transactions) => transactions.filter((t) => t.type === 'expense');

/* ---------- beneficiari ---------- */

// parole che le banche aggiungono e che non identificano chi riceve il pagamento
const NOISE = new Set(['pagamento', 'pagam', 'pag', 'carta', 'visa', 'debit', 'mastercard', 'maestro', 'pos', 'addebito',
  'sdd', 'diretto', 'presso', 'acquisto', 'card', 'payment', 'di', 'del', 'della', 'il', 'la', 'lo', 'n', 'nr', 'num',
  'op', 'ref', 'rif', 'su', 'con', 'www', 'com', 'it', 'eu', 'srl', 'spa', 'ltd', 'gmbh', 'sa', 'bv', 'inc']);

/** Chiave del beneficiario: "Pagamento Visa NETFLIX.COM 12/03" e "NETFLIX.COM AMSTERDAM" -> "netflix amsterdam"/"netflix". */
export function merchantKey(description) {
  const words = String(description ?? '').toLocaleLowerCase('it')
    .replace(/\d+/g, ' ')
    .replace(/[^\p{L}]+/gu, ' ')
    .split(' ')
    .filter((w) => w.length > 1 && !NOISE.has(w));
  return words.slice(0, 2).join(' ') || String(description ?? '').trim().toLocaleLowerCase('it');
}

/** Raggruppa per beneficiario; l'etichetta è la descrizione più frequente del gruppo. */
function groupByMerchant(transactions) {
  const groups = new Map();
  for (const t of transactions) {
    const key = merchantKey(t.description);
    if (!key) continue;
    const g = groups.get(key) ?? { key, items: [] };
    g.items.push(t);
    groups.set(key, g);
  }
  for (const g of groups.values()) {
    const freq = new Map();
    const cats = new Map();
    for (const t of g.items) {
      freq.set(t.description, (freq.get(t.description) ?? 0) + 1);
      cats.set(t.categoryId, (cats.get(t.categoryId) ?? 0) + 1);
    }
    g.label = [...freq].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0][0];
    g.categoryId = [...cats].sort((a, b) => b[1] - a[1])[0][0];
  }
  return [...groups.values()];
}

/** Dove spendi di più: beneficiari ordinati per totale speso. */
export function topMerchants(transactions, limit = 10) {
  const all = sum(expensesOf(transactions).map((t) => t.amountCents));
  return groupByMerchant(expensesOf(transactions))
    .map((g) => {
      const total = sum(g.items.map((t) => t.amountCents));
      return {
        key: g.key, label: g.label, categoryId: g.categoryId, total, count: g.items.length,
        average: Math.round(total / g.items.length), share: all ? (total / all) * 100 : 0,
        last: g.items.map((t) => t.date).sort().at(-1),
      };
    })
    .sort((a, b) => b.total - a.total || b.count - a.count)
    .slice(0, limit);
}

/* ---------- spese ricorrenti ---------- */

const FREQUENCIES = {
  monthly: { min: 25, max: 36, months: 1, minCount: 3, perYear: 12, grace: 45 },
  annual: { min: 340, max: 390, months: 12, minCount: 2, perYear: 1, grace: 400 },
};

function addMonthsToDate(iso, months) {
  const day = Number(iso.slice(8, 10));
  const month = addMonths(monthKey(iso), months);
  const last = lastDayOfMonth(month);
  return day > Number(last.slice(8, 10)) ? last : `${month}-${iso.slice(8, 10)}`;
}

/**
 * Spese che tornano a intervalli regolari (abbonamenti, bollette, rate).
 * Un gruppo è ricorrente se gli intervalli tipici sono di circa un mese (almeno 3 pagamenti)
 * o di circa un anno (almeno 2) e gli importi recenti sono simili tra loro.
 * `active` è falso se il pagamento atteso manca da troppo tempo.
 */
export function detectRecurring(transactions, today) {
  const found = [];
  for (const g of groupByMerchant(expensesOf(transactions))) {
    const items = [...g.items].sort((a, b) => a.date.localeCompare(b.date));
    // più pagamenti nello stesso giorno contano come uno solo (es. due addebiti dello stesso servizio)
    const dates = [...new Set(items.map((t) => t.date))];
    if (dates.length < 2) continue;
    const gaps = dates.slice(1).map((d, i) => daysBetween(dates[i], d));
    const typical = median(gaps);
    const kind = Object.keys(FREQUENCIES).find((k) => typical >= FREQUENCIES[k].min && typical <= FREQUENCIES[k].max);
    if (!kind) continue;
    const freq = FREQUENCIES[kind];
    if (dates.length < freq.minCount) continue;
    // almeno due intervalli su tre devono essere regolari
    const regular = gaps.filter((x) => x >= freq.min && x <= freq.max).length;
    if (regular < Math.ceil(gaps.length * 0.66)) continue;
    const recent = items.slice(-6).map((t) => t.amountCents);
    const amount = median(recent);
    if (amount <= 0 || recent.some((a) => a < amount * 0.5 || a > amount * 1.5)) continue;
    const last = dates.at(-1);
    found.push({
      key: g.key, label: g.label, categoryId: g.categoryId, frequency: kind, amountCents: amount,
      monthlyCents: Math.round((amount * freq.perYear) / 12), annualCents: amount * freq.perYear,
      count: items.length, first: dates[0], last, next: addMonthsToDate(last, freq.months),
      variable: recent.some((a) => a !== amount),
      active: daysBetween(last, today) <= freq.grace,
    });
  }
  return found.sort((a, b) => b.annualCents - a.annualCents);
}

/* ---------- tasso di risparmio ---------- */

/** Quota delle entrate non spesa, in percentuale. null se non ci sono entrate. */
export function savingsRate(income, expense) {
  return income > 0 ? ((income - expense) / income) * 100 : null;
}

/* ---------- media per categoria ---------- */

/**
 * Media mensile delle uscite per categoria negli `n` mesi interi prima di `month`
 * (solo i mesi da quando ci sono dati). I mesi senza spese in una categoria contano come zero.
 */
export function categoryAverages(transactions, month, n = 6) {
  const flows = transactions.filter((t) => t.type !== 'transfer');
  if (!flows.length) return { months: 0, byCategory: new Map(), total: 0 };
  const firstMonth = flows.map((t) => monthKey(t.date)).sort()[0];
  const from = [addMonths(month, -n), firstMonth].sort().at(-1);
  const to = addMonths(month, -1);
  const months = from <= to ? monthRange(from, to).length : 0;
  const byCategory = new Map();
  if (!months) return { months, byCategory, total: 0 };
  for (const t of expensesOf(flows)) {
    const m = monthKey(t.date);
    if (m < from || m > to) continue;
    byCategory.set(t.categoryId, (byCategory.get(t.categoryId) ?? 0) + t.amountCents);
  }
  for (const [id, total] of byCategory) byCategory.set(id, Math.round(total / months));
  return { months, byCategory, total: sum([...byCategory.values()]) };
}

/* ---------- previsione di fine mese ---------- */

/**
 * Previsione delle uscite di `month` per categoria.
 *  - mese passato: il totale effettivo;
 *  - mese in corso: speso finora + ricorrenti non ancora addebitate + spese variabili
 *    proiettate al ritmo attuale, bilanciato con la media dei mesi precedenti
 *    (a inizio mese pesa di più la media, verso la fine il ritmo reale);
 *  - mese futuro: null.
 */
export function monthForecast(transactions, month, today, { recurring, averages } = {}) {
  const current = monthKey(today);
  if (month > current) return null;
  const inMonth = expensesOf(transactions).filter((t) => monthKey(t.date) === month);
  const spentBy = new Map();
  for (const t of inMonth) spentBy.set(t.categoryId, (spentBy.get(t.categoryId) ?? 0) + t.amountCents);
  const spent = sum(inMonth.map((t) => t.amountCents));
  if (month < current) {
    const byCategory = new Map([...spentBy].map(([id, v]) => [id, { spent: v, projected: v, upcoming: 0 }]));
    return { month, spent, projected: spent, upcoming: 0, byCategory, complete: true, upcomingItems: [] };
  }

  const rec = (recurring ?? detectRecurring(transactions, today)).filter((r) => r.active);
  const avg = averages ?? categoryAverages(transactions, month);
  const end = lastDayOfMonth(month);
  const daysIn = Number(end.slice(8, 10));
  const elapsed = Number(today.slice(8, 10));
  const weight = avg.months ? elapsed / daysIn : 1;
  const recurringKeys = new Set(rec.map((r) => r.key));
  const paidKeys = new Set(inMonth.map((t) => merchantKey(t.description)).filter((k) => recurringKeys.has(k)));
  // non ancora addebitate questo mese: attese entro fine mese (o in ritardo di pochi giorni)
  const upcomingItems = rec.filter((r) => !paidKeys.has(r.key) && r.next <= end
    && (r.next > today || (r.frequency === 'monthly' && daysBetween(r.next, today) <= 10)));
  // ricorrenti mensili per categoria: tolte dalla media per ottenere la sola parte variabile
  const monthlyRecurring = new Map();
  for (const r of rec.filter((x) => x.frequency === 'monthly')) {
    monthlyRecurring.set(r.categoryId, (monthlyRecurring.get(r.categoryId) ?? 0) + r.amountCents);
  }

  const ids = new Set([...spentBy.keys(), ...avg.byCategory.keys(), ...upcomingItems.map((r) => r.categoryId)]);
  const byCategory = new Map();
  for (const id of ids) {
    const items = inMonth.filter((t) => t.categoryId === id);
    const fixed = sum(items.filter((t) => recurringKeys.has(merchantKey(t.description))).map((t) => t.amountCents));
    const variable = (spentBy.get(id) ?? 0) - fixed;
    const upcoming = sum(upcomingItems.filter((r) => r.categoryId === id).map((r) => r.amountCents));
    const pace = (variable / elapsed) * daysIn;
    const usual = Math.max(0, (avg.byCategory.get(id) ?? 0) - (monthlyRecurring.get(id) ?? 0));
    const projectedVariable = Math.max(variable, Math.round(weight * pace + (1 - weight) * usual));
    byCategory.set(id, { spent: spentBy.get(id) ?? 0, upcoming, projected: fixed + upcoming + projectedVariable });
  }
  const projected = sum([...byCategory.values()].map((c) => c.projected));
  const upcoming = sum(upcomingItems.map((r) => r.amountCents));
  return { month, spent, projected, upcoming, byCategory, complete: false, upcomingItems, elapsed, daysIn };
}

/* ---------- budget ---------- */

/** Stato dei budget di un mese: speso, previsto, rimanente e livello di allerta. */
export function budgetStatus(budgets, forecast) {
  return Object.entries(budgets ?? {})
    .filter(([, limit]) => Number.isSafeInteger(limit) && limit > 0)
    .map(([categoryId, limit]) => {
      const c = forecast?.byCategory.get(categoryId) ?? { spent: 0, projected: 0 };
      const level = c.spent > limit ? 'over' : c.projected > limit ? 'risk' : c.spent >= limit * 0.8 ? 'near' : 'ok';
      return {
        categoryId, limit, spent: c.spent, projected: c.projected, remaining: limit - c.spent,
        usedPct: (c.spent / limit) * 100, level,
      };
    })
    .sort((a, b) => b.usedPct - a.usedPct);
}

/* ---------- regole di categorizzazione ---------- */

export const normalizeRuleText = (text) => String(text ?? '').trim().replace(/\s+/g, ' ').slice(0, 100);

/** Categoria indicata dalla prima regola il cui testo compare nella descrizione o nelle note. */
export function ruleCategory(rules, { description, notes }, type, categories) {
  if (type !== 'income' && type !== 'expense') return null;
  const text = `${description ?? ''} ${notes ?? ''}`.toLocaleLowerCase('it');
  for (const rule of rules ?? []) {
    const needle = normalizeRuleText(rule.text).toLocaleLowerCase('it');
    if (!needle || !text.includes(needle)) continue;
    const category = categories.find((c) => c.id === rule.categoryId);
    if (category?.type === type) return category.id;
  }
  return null;
}

/** Movimenti esistenti che una o più regole sposterebbero in un'altra categoria. */
export function ruleChanges(transactions, rules, categories) {
  return transactions
    .map((t) => ({ t, categoryId: ruleCategory(rules, t, t.type, categories) }))
    .filter((x) => x.categoryId && x.categoryId !== x.t.categoryId);
}

/** Quanti movimenti contengono il testo della regola (per mostrarlo accanto alla regola). */
export function ruleMatches(transactions, rule, categories) {
  const type = categories.find((c) => c.id === rule.categoryId)?.type;
  return transactions.filter((t) => t.type === type && ruleCategory([rule], t, type, categories)).length;
}
