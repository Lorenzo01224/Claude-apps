/**
 * Anteprima dell'importazione: funzioni pure, senza DOM né database.
 *
 * Per ogni riga del file decide una proposta (entrata, uscita, trasferimento,
 * operazione su titoli) e cerca i possibili doppioni tra i movimenti già presenti.
 * L'utente sceglie poi cosa tenere; le rilevazioni dei saldi non vengono mai toccate.
 */
import { DEFAULT_CATEGORIES, AUTO_ACCOUNTS } from '../core/constants.js';
import { compact, abiOf, BANKS_BY_ABI } from './common.js';
import { ruleCategory } from '../core/insights.js';

const TRANSFER_DAYS = 5; // un bonifico può arrivare qualche giorno dopo la partenza

const days = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
const sameName = (a, b) => a.toLocaleLowerCase('it') === b.toLocaleLowerCase('it');

/** Categorie selezionabili: quelle dell'utente più le predefinite mancanti (create all'importazione). */
export function categoryOptions(state, type) {
  const own = state.categories.filter((c) => c.type === type);
  const missing = DEFAULT_CATEGORIES.filter((d) => d.type === type
    && !own.some((c) => c.id === d.id || sameName(c.name, d.name)));
  return [...own.map((c) => ({ ...c, isNew: false })), ...missing.map((c) => ({ ...c, isNew: true }))]
    .sort((a, b) => a.name.localeCompare(b.name, 'it'));
}

/** Categoria dell'utente corrispondente a una predefinita (per id o per nome). */
export function resolveCategory(state, defaultId, type) {
  const options = categoryOptions(state, type);
  const fallback = type === 'income' ? 'inc-altro' : 'exp-altro';
  for (const id of [defaultId, fallback]) {
    const def = DEFAULT_CATEGORIES.find((d) => d.id === id);
    const hit = options.find((c) => c.id === id) ?? (def && options.find((c) => sameName(c.name, def.name)));
    if (hit) return hit.id;
  }
  return options[0]?.id ?? '';
}

/** Le regole dell'utente hanno la precedenza sulla categoria proposta dalla banca. */
function categoryFor(state, row, defaultId, type) {
  const own = ruleCategory(state.settings?.rules, row, type, state.categories);
  return own ?? resolveCategory(state, defaultId, type);
}

/**
 * Conto dall'altra parte di un trasferimento: IBAN già visto, nome della banca nel testo,
 * oppure l'unico altro conto (solo se la banca non indica un IBAN: potrebbe essere un conto non inserito).
 */
/** Conto automatico già esistente, oppure il segnaposto che lo farà creare all'importazione. */
export function autoAccount(state, key, accountId) {
  const def = AUTO_ACCOUNTS[key];
  const others = state.accounts.filter((a) => !a.archived && a.id !== accountId);
  const hit = key === '@contanti' ? others.find((a) => a.type === 'Contanti') : others.find((a) => sameName(a.name, def.name));
  return hit?.id ?? key;
}

export function guessAccount(row, state, accountId) {
  const others = state.accounts.filter((a) => !a.archived && a.id !== accountId);
  if (row.cashDesk) return autoAccount(state, '@contanti', accountId);
  const known = row.iban && state.settings.ibanAccounts?.[row.iban];
  if (known && others.some((a) => a.id === known)) return known;
  const text = compact(`${row.description} ${row.notes} ${BANKS_BY_ABI[abiOf(row.iban)] ?? ''}`);
  const hits = others.filter((a) => [a.bank, a.name].map(compact).some((w) => w.length >= 4 && text.includes(w)));
  if (hits.length === 1) return hits[0].id;
  return others.length === 1 && !row.iban ? others[0].id : '';
}

/** +1 se il movimento porta denaro sul conto, -1 se lo toglie. */
function direction(t, accountId) {
  if (t.type === 'transfer') return t.accountId === accountId ? -1 : 1;
  return t.type === 'income' ? 1 : -1;
}

/**
 * Elementi dell'anteprima. Ogni elemento ha `status`:
 *  - 'imported': già importato in precedenza (stesso identificativo), viene saltato;
 *  - 'duplicate': simile a un movimento già presente (`match`), l'utente sceglie;
 *  - 'new': da importare.
 */
export function buildPreview(statement, state, accountId) {
  const importIds = new Set([...state.transactions, ...(state.investmentOps ?? [])].map((x) => x.importId).filter(Boolean));
  const candidates = state.transactions.filter((t) => t.accountId === accountId || t.toAccountId === accountId);
  const used = new Set();
  const take = (test) => {
    const hit = candidates.find((t) => !used.has(t.id) && test(t));
    if (hit) used.add(hit.id);
    return hit ?? null;
  };

  // prima i già importati, così non "consumano" i movimenti inseriti a mano
  const items = statement.rows.map((row) => ({ row, status: importIds.has(row.externalId) ? 'imported' : 'new' }));
  for (const item of items) {
    const { row } = item;
    if (item.status === 'imported') { item.action = 'skip'; continue; }
    if (row.kind === 'investment') { item.action = 'import'; continue; }
    const amount = Math.abs(row.amountCents);
    const sign = Math.sign(row.amountCents);
    const same = (t) => t.amountCents === amount && direction(t, accountId) === sign;
    const match = take((t) => same(t) && (t.date === row.date || t.date === row.valueDate))
      ?? (row.suggested === 'transfer' ? take((t) => same(t) && t.type === 'transfer' && days(t.date, row.date) <= TRANSFER_DAYS) : null);
    item.type = row.suggested;
    item.categoryId = row.suggested === 'transfer' ? '' : categoryFor(state, row, row.category, row.suggested);
    item.otherAccountId = row.suggested === 'transfer' ? guessAccount(row, state, accountId) : '';
    if (match) Object.assign(item, { status: 'duplicate', match, action: 'keep' });
    else item.action = 'import';
  }
  resolveTransfers(items, state, accountId);
  return items;
}

/**
 * Completa da sola i trasferimenti senza l'altro conto, per non fare domande:
 *  1. un bonifico già presente dall'altra parte (doppione) indica il conto e il suo IBAN;
 *  2. le altre righe con lo stesso IBAN usano lo stesso conto;
 *  3. se il conto non è nel programma, resta un trasferimento verso "Altri conti a mio nome"
 *     (creato se manca): sono soldi tuoi, non entrate o uscite.
 */
function resolveTransfers(items, state, accountId) {
  const byIban = {};
  for (const item of items) {
    const t = item.match;
    if (item.status !== 'duplicate' || t?.type !== 'transfer' || item.type !== 'transfer') continue;
    item.otherAccountId ||= t.accountId === accountId ? t.toAccountId : t.accountId;
    if (item.row.iban && item.otherAccountId) byIban[item.row.iban] = item.otherAccountId;
  }
  for (const item of items) {
    if (item.status === 'imported' || item.type !== 'transfer' || item.otherAccountId) continue;
    item.otherAccountId = byIban[item.row.iban] ?? '';
    if (item.otherAccountId) continue;
    item.otherAccountId = item.autoAccountId = autoAccount(state, '@altri-conti', accountId);
    item.outside = true; // l'utente può comunque scegliere un altro conto o "Entrata"/"Uscita"
  }
}

/** Tipi selezionabili per una riga di denaro: il segno decide entrata o uscita. */
export const typeChoices = (row) => (row.amountCents > 0 ? ['income', 'transfer'] : ['expense', 'transfer']);

/** Quando l'utente cambia tipo, la categoria proposta segue. */
export function setItemType(item, type, state, accountId) {
  item.type = type;
  if (type === 'transfer') {
    item.categoryId = '';
    item.otherAccountId ||= guessAccount(item.row, state, accountId);
  } else {
    const wanted = item.row.suggested === type ? item.row.category : type === 'income' ? 'inc-altro' : 'exp-altro';
    item.categoryId = categoryFor(state, item.row, wanted, type);
  }
}

/** Righe che bloccano l'importazione (es. trasferimento senza il secondo conto). */
export const incomplete = (items) => items.filter((i) => ['import', 'replace', 'both'].includes(i.action)
  && i.row.kind === 'cash' && (i.type === 'transfer' ? !i.otherAccountId : !i.categoryId));

/** Traduce le scelte dell'anteprima nei dati da salvare. */
export function buildImport(items, accountId) {
  const transactions = [];
  const operations = [];
  const replaceIds = [];
  const ibanAccounts = {};
  for (const item of items) {
    if (!['import', 'replace', 'both'].includes(item.action)) continue;
    const { row } = item;
    if (item.action === 'replace' && item.match) replaceIds.push(item.match.id);
    if (row.kind === 'investment') {
      operations.push({ importId: row.externalId, accountId, date: row.date, description: row.description, notes: row.notes, ...row.op });
      continue;
    }
    const transfer = item.type === 'transfer';
    const incoming = row.amountCents > 0;
    // il conto "Altri conti a mio nome" non si impara: l'IBAN resta libero per il conto vero
    if (transfer && row.iban && item.otherAccountId !== item.autoAccountId) ibanAccounts[row.iban] = item.otherAccountId;
    transactions.push({
      importId: row.externalId, type: item.type, amountCents: Math.abs(row.amountCents),
      description: row.description, notes: row.notes, date: row.date,
      categoryId: transfer ? '' : item.categoryId,
      accountId: transfer && incoming ? item.otherAccountId : accountId,
      toAccountId: transfer ? (incoming ? accountId : item.otherAccountId) : '',
    });
  }
  return { transactions, operations, replaceIds, ibanAccounts };
}

/* ---------- riepilogo delle operazioni su titoli ---------- */

/** Posizioni ricavate dalle operazioni importate, raggruppate per ISIN (o per nome). */
export function positions(operations) {
  const groups = new Map();
  for (const op of [...operations].sort((a, b) => a.date.localeCompare(b.date))) {
    const key = op.isin || compact(op.name);
    const g = groups.get(key) ?? { key, isin: op.isin, name: op.name, assetClass: op.assetClass, quantity: 0, paidCents: 0, receivedCents: 0, incomeCents: 0, operations: [] };
    const net = op.amountCents + op.feeCents + op.taxCents;
    g.quantity += op.quantity;
    if (net < 0) g.paidCents -= net;
    else if (op.kind === 'dividend' || op.kind === 'coupon') g.incomeCents += net;
    else g.receivedCents += net;
    if (op.name.length > g.name.length) g.name = op.name;
    g.assetClass ||= op.assetClass;
    g.operations.push(op);
    groups.set(key, g);
  }
  // 'open': quote ancora in mano; 'closed': vendute o rimborsate tutte; 'partial': il file non
  // contiene tutti gli acquisti (es. vendite o dividendi di titoli comprati prima del periodo esportato)
  return [...groups.values()].map((g) => ({
    ...g,
    status: g.quantity > 0 ? 'open' : g.quantity === 0 && g.operations.some((o) => o.kind === 'buy') ? 'closed' : 'partial',
    resultCents: g.receivedCents + g.incomeCents - g.paidCents,
    lastDate: g.operations.at(-1).date,
  })).sort((a, b) => Number(a.status !== 'open') - Number(b.status !== 'open') || b.lastDate.localeCompare(a.lastDate));
}
