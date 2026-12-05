/**
 * Strumenti seguiti per quote: calcoli puri.
 * Quantità in milionesimi di quota, prezzi in decimillesimi di euro, importi in centesimi.
 */
import { isValidISO, addMonths, monthKey, lastDayOfMonth } from './dates.js';

export const QTY_SCALE = 1_000_000;
export const PRICE_SCALE = 10_000;
export const MAX_QUANTITY = 1_000_000 * QTY_SCALE; // 1 milione di quote
export const MAX_PRICE = 100_000 * PRICE_SCALE; // 100.000 € per quota

/**
 * Numero con la virgola (o il punto) fino a `decimals` cifre. "47.416" è ambiguo
 * (47 mila o 47 virgola 416?) e viene rifiutato: meglio chiedere la virgola.
 */
export function parseScaled(text, decimals) {
  const s = String(text).replace(/[\s€]/g, '');
  let m = s.match(/^([1-9]\d{0,2}(?:\.\d{3})+|\d+),(\d+)$/);
  if (!m) {
    if (/^[1-9]\d{0,2}\.\d{3}$/.test(s)) return null;
    m = s.match(/^(\d+)(?:\.(\d+))?$/);
  }
  if (!m || (m[2]?.length ?? 0) > decimals) return null;
  const value = Number(m[1].replace(/\./g, '') + (m[2] ?? '').padEnd(decimals, '0'));
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

export const parseQuantity = (text) => parseScaled(text, 6);
export const parsePrice = (text) => parseScaled(text, 4);

export const formatQuantity = (q) => new Intl.NumberFormat('it-IT', { maximumFractionDigits: 6 }).format(q / QTY_SCALE);
export const formatPrice = (p) => new Intl.NumberFormat('it-IT', {
  style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 4,
}).format(p / PRICE_SCALE);

/** quantità × prezzo, arrotondato al centesimo senza errori in virgola mobile. */
export function amountCents(quantity, price) {
  const divisor = BigInt((QTY_SCALE * PRICE_SCALE) / 100);
  return Number((BigInt(quantity) * BigInt(price) + divisor / 2n) / divisor);
}

export const lotCost = (lot) => amountCents(lot.quantity, lot.price) + lot.feesCents;

export function validISIN(isin) {
  if (typeof isin !== 'string' || !/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(isin)) return false;
  const digits = [...isin].map((c) => parseInt(c, 36)).join('');
  let total = 0;
  [...digits].reverse().forEach((d, i) => {
    const n = Number(d) * (i % 2 ? 2 : 1);
    total += n > 9 ? n - 9 : n;
  });
  return total % 10 === 0;
}

export function validateLot(lot, today) {
  const errors = {};
  if (!Number.isSafeInteger(lot.quantity) || lot.quantity <= 0 || lot.quantity > MAX_QUANTITY) errors.quantity = 'Numero di quote non valido (es. 1 oppure 2,5).';
  if (!Number.isSafeInteger(lot.price) || lot.price <= 0 || lot.price > MAX_PRICE) errors.price = 'Prezzo non valido: usa la virgola (es. 47,416).';
  if (!Number.isSafeInteger(lot.feesCents) || lot.feesCents < 0 || lot.feesCents > MAX_PRICE) errors.fees = 'Commissioni non valide.';
  if (!isValidISO(lot.date) || lot.date > today) errors.date = 'Data non valida o futura (GG/MM/AAAA).';
  return errors;
}

/**
 * Ricava valore e capitale per ogni data nota. Per ogni giorno vale l'ultima
 * quotazione disponibile; il prezzo di acquisto si usa solo finché non ce n'è una
 * (altrimenti un acquisto fatto di sabato sostituirebbe la chiusura di venerdì).
 */
export function buildSeries({ lots, prices }) {
  if (!lots.length) return [];
  const ordered = [...lots].sort((a, b) => a.date.localeCompare(b.date));
  const first = ordered[0].date;
  const dates = [...new Set([...ordered.map((l) => l.date), ...Object.keys(prices)])].sort();
  let quote = null;
  let paid = null;
  const series = [];
  for (const date of dates) {
    quote = prices[date] ?? quote;
    paid = ordered.findLast((l) => l.date === date)?.price ?? paid;
    if (date < first) continue;
    const price = quote ?? paid;
    const held = ordered.filter((l) => l.date <= date);
    const quantity = held.reduce((a, l) => a + l.quantity, 0);
    series.push({
      date, price, quantity,
      valueCents: amountCents(quantity, price),
      capitalCents: held.reduce((a, l) => a + lotCost(l), 0),
    });
  }
  return series;
}

/* ---------- PAC: piano di acquisto mensile, confermato a mano ---------- */

/** Stesso giorno del mese successivo; nei mesi più corti si usa l'ultimo giorno. */
export function nextMonthly(date, day) {
  const month = addMonths(monthKey(date), 1);
  return `${month}-${String(Math.min(day, Number(lastDayOfMonth(month).slice(8)))).padStart(2, '0')}`;
}

export const planDue = (plan, today) => Boolean(plan) && plan.next <= today;

export function validatePlan(plan) {
  const errors = {};
  if (!Number.isSafeInteger(plan.amountCents) || plan.amountCents <= 0 || plan.amountCents > MAX_PRICE) errors.amount = 'Inserisci l\'importo mensile.';
  if (!Number.isSafeInteger(plan.feesCents) || plan.feesCents < 0 || plan.feesCents > MAX_PRICE) errors.fees = 'Commissioni non valide.';
  if (!isValidISO(plan.next)) errors.next = 'Data non valida (GG/MM/AAAA).';
  if (!Number.isInteger(plan.day) || plan.day < 1 || plan.day > 31) errors.next ??= 'Giorno non valido.';
  return errors;
}

/** Valori proposti per la rata: prima chiusura dal giorno previsto, altrimenti l'ultima nota. */
export function planProposal(plan, prices) {
  const dates = Object.keys(prices).sort();
  const date = dates.find((d) => d >= plan.next) ?? dates.at(-1);
  const price = date ? prices[date] : null;
  // quote = importo / prezzo, con quattro decimali
  const quantity = price ? Math.round((plan.amountCents * 100 * 10_000) / price) * (QTY_SCALE / 10_000) : null;
  return { price, quantity };
}
