/**
 * Logica finanziaria: funzioni pure, senza accesso a DOM o database.
 *
 * Regole:
 *  - il saldo di un conto è l'ultimo valore DICHIARATO dall'utente; i movimenti non lo modificano;
 *  - i trasferimenti non sono né entrate né uscite;
 *  - gli investimenti pesano sul patrimonio al valore attuale, separati dalla liquidità.
 */
import { monthKey, monthRange } from './dates.js';
import { sum } from './money.js';

/** Ultima rilevazione (per data) di un conto o investimento. */
export function latestSnapshot(snapshots, entityId, upTo = '9999-99-99') {
  let best = null;
  for (const s of snapshots) {
    if (s.entityId === entityId && s.date <= upTo && (!best || s.date > best.date)) best = s;
  }
  return best;
}

export function accountsWithBalance(state) {
  return state.accounts
    .filter((a) => !a.archived)
    .map((a) => {
      const snap = latestSnapshot(state.snapshots, a.id);
      return { ...a, balanceCents: snap?.valueCents ?? 0, balanceDate: snap?.date ?? '' };
    });
}

export function investmentsWithValue(state) {
  return state.investments.map((inv) => {
    const snap = latestSnapshot(state.snapshots, inv.id);
    const valueCents = snap?.valueCents ?? 0;
    const capitalCents = snap?.capitalCents ?? 0;
    return {
      ...inv, valueCents, capitalCents, valueDate: snap?.date ?? '',
      gainCents: valueCents - capitalCents,
      gainPct: capitalCents > 0 ? ((valueCents - capitalCents) / capitalCents) * 100 : null,
    };
  });
}

export function investmentSummary(state) {
  const items = investmentsWithValue(state);
  const capitalCents = sum(items.map((i) => i.capitalCents));
  const valueCents = sum(items.map((i) => i.valueCents));
  return {
    items, capitalCents, valueCents,
    gainCents: valueCents - capitalCents,
    gainPct: capitalCents > 0 ? ((valueCents - capitalCents) / capitalCents) * 100 : null,
  };
}

export function wealth(state) {
  const liquidity = sum(accountsWithBalance(state).map((a) => a.balanceCents));
  const invested = sum(investmentsWithValue(state).map((i) => i.valueCents));
  return { liquidity, invested, total: liquidity + invested };
}

/**
 * Evoluzione del patrimonio: un punto per ogni data con almeno una rilevazione.
 * Ogni voce conta con l'ultimo valore noto a quella data.
 */
export function wealthHistory(state) {
  const liquid = new Set(state.accounts.filter((a) => !a.archived).map((a) => a.id));
  const invest = new Set(state.investments.map((i) => i.id));
  const relevant = state.snapshots
    .filter((s) => liquid.has(s.entityId) || invest.has(s.entityId))
    .sort((a, b) => a.date.localeCompare(b.date));
  const current = new Map();
  const points = [];
  relevant.forEach((s, i) => {
    current.set(s.entityId, s.valueCents);
    if (relevant[i + 1]?.date === s.date) return;
    let liquidity = 0;
    let invested = 0;
    for (const [id, v] of current) {
      if (liquid.has(id)) liquidity += v;
      else invested += v;
    }
    points.push({ date: s.date, liquidity, invested, total: liquidity + invested });
  });
  return points;
}

/**
 * Filtra i movimenti. Con il filtro conto, un trasferimento corrisponde
 * sia al conto di partenza sia a quello di arrivo.
 */
export function filterTransactions(transactions, f = {}) {
  const q = (f.search ?? '').trim().toLocaleLowerCase('it');
  return transactions.filter((t) =>
    (!f.type || t.type === f.type) &&
    (!f.categoryId || t.categoryId === f.categoryId) &&
    (!f.accountId || t.accountId === f.accountId || t.toAccountId === f.accountId) &&
    (!f.from || t.date >= f.from) &&
    (!f.to || t.date <= f.to) &&
    (!q || `${t.description} ${t.notes}`.toLocaleLowerCase('it').includes(q)));
}

/** Ordine cronologico: dal più recente al meno recente. */
export function sortByDateDesc(transactions) {
  return [...transactions].sort((a, b) =>
    b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}

export function totals(transactions) {
  let income = 0;
  let expense = 0;
  let incomeCount = 0;
  let expenseCount = 0;
  for (const t of transactions) {
    if (t.type === 'income') { income += t.amountCents; incomeCount++; }
    else if (t.type === 'expense') { expense += t.amountCents; expenseCount++; }
  }
  return { income, expense, net: income - expense, incomeCount, expenseCount };
}

/** Totali per categoria di un tipo ('income' | 'expense'), dal più alto. */
export function byCategory(transactions, type) {
  const map = new Map();
  for (const t of transactions) {
    if (t.type !== type) continue;
    const row = map.get(t.categoryId) ?? { categoryId: t.categoryId, total: 0, count: 0 };
    row.total += t.amountCents;
    row.count++;
    map.set(t.categoryId, row);
  }
  const all = sum([...map.values()].map((r) => r.total));
  return [...map.values()]
    .map((r) => ({ ...r, share: all ? (r.total / all) * 100 : 0 }))
    .sort((a, b) => b.total - a.total);
}

/**
 * Serie mensile continua. `count` indica quanti entrate/uscite sono registrate:
 * un mese a zero perché vuoto resta distinguibile.
 */
export function monthlySeries(transactions, from, to) {
  const flows = transactions.filter((t) => t.type !== 'transfer');
  if (!flows.length && !(from && to)) return [];
  const months = flows.map((t) => monthKey(t.date)).sort();
  const start = from ?? months[0];
  const end = to ?? months.at(-1);
  const buckets = new Map(monthRange(start, end).map((m) => [m, []]));
  for (const t of flows) buckets.get(monthKey(t.date))?.push(t);
  return [...buckets].map(([month, list]) => ({ month, ...totals(list), count: list.length }));
}

/**
 * Variazione rispetto a un valore precedente.
 * Se il precedente è zero la percentuale non è definita (pct = null).
 */
export function change(current, previous) {
  const diff = current - previous;
  if (previous === 0) return { diff, pct: current === 0 ? 0 : null };
  return { diff, pct: (diff / Math.abs(previous)) * 100 };
}

/** Confronto tra due mesi. `hasA`/`hasB` indicano se esistono dati. */
export function compareMonths(transactions, monthA, monthB) {
  const pick = (m) => transactions.filter((t) => t.type !== 'transfer' && monthKey(t.date) === m);
  const listA = pick(monthA);
  const listB = pick(monthB);
  const a = totals(listA);
  const b = totals(listB);
  const catA = new Map(byCategory(listA, 'expense').map((r) => [r.categoryId, r.total]));
  const catB = new Map(byCategory(listB, 'expense').map((r) => [r.categoryId, r.total]));
  const categories = [...new Set([...catA.keys(), ...catB.keys()])]
    .map((id) => ({ categoryId: id, a: catA.get(id) ?? 0, b: catB.get(id) ?? 0, ...change(catB.get(id) ?? 0, catA.get(id) ?? 0) }))
    .sort((x, y) => Math.max(y.a, y.b) - Math.max(x.a, x.b));
  return { a, b, hasA: listA.length > 0, hasB: listB.length > 0, categories };
}
