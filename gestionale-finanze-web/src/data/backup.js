/**
 * Backup JSON: esportazione completa e importazione con controlli severi.
 * I record vengono ricostruiti campo per campo: nulla di sconosciuto entra nel database.
 */
import { APP_ID, APP_VERSION, SCHEMA_VERSION, DEFAULT_SETTINGS, ACCOUNT_ICONS, TX_TYPES } from '../core/constants.js';
import { isValidISO } from '../core/dates.js';
import { MAX_CENTS } from '../core/money.js';
import { validateLot, validatePlan, validISIN, MAX_QUANTITY, MAX_PRICE } from '../core/tracking.js';

const LISTS = ['accounts', 'investments', 'snapshots', 'transactions', 'categories'];

export function createBackup(state, exportedAt = new Date().toISOString()) {
  return {
    app: APP_ID,
    appVersion: APP_VERSION,
    schemaVersion: SCHEMA_VERSION,
    exportedAt,
    data: {
      ...Object.fromEntries(LISTS.map((k) => [k, state[k]])),
      settings: { ...state.settings, apiKey: undefined }, // la chiave non finisce nel file
    },
  };
}

class BackupError extends Error {}
const fail = (message) => { throw new BackupError(message); };

const rules = {
  str: (v) => typeof v === 'string' && v.length <= 5000,
  req: (v) => typeof v === 'string' && v.trim() !== '' && v.length <= 500,
  id: (v) => typeof v === 'string' && /^[\w@.-]{1,120}$/.test(v),
  optId: (v) => v === '' || rules.id(v),
  cents: (v) => Number.isSafeInteger(v) && Math.abs(v) <= MAX_CENTS,
  positive: (v) => rules.cents(v) && v > 0,
  nonNegative: (v) => rules.cents(v) && v >= 0,
  date: isValidISO,
  bool: (v) => typeof v === 'boolean',
  color: (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v),
};

const SCHEMAS = {
  accounts: { id: 'id', name: 'req', bank: 'str', type: 'req', color: 'color', icon: (v) => ACCOUNT_ICONS.includes(v),
    description: 'str', archived: 'bool', createdAt: 'str', updatedAt: 'str' },
  investments: { id: 'id', name: 'req', type: 'req', platform: 'str', notes: 'str', createdAt: 'str', updatedAt: 'str' },
  snapshots: { id: 'id', entityType: (v) => v === 'account' || v === 'investment', entityId: 'id', date: 'date',
    valueCents: 'cents', recordedAt: 'str' },
  transactions: { id: 'id', type: (v) => typeof v === 'string' && Object.hasOwn(TX_TYPES, v), amountCents: 'positive', description: 'req',
    categoryId: 'optId', accountId: 'id', toAccountId: 'optId', date: 'date', notes: 'str', createdAt: 'str', updatedAt: 'str' },
  categories: { id: 'id', name: 'req', type: (v) => v === 'income' || v === 'expense', color: 'color' },
};

const LABELS = { accounts: 'conti', investments: 'investimenti', snapshots: 'storico saldi',
  transactions: 'movimenti', categories: 'categorie' };

function cleanTracking(t, where) {
  const bad = () => fail(`Dati sulle quote non validi (${where}).`);
  if (!t || !validISIN(t.isin) || typeof t.symbol !== 'string' || !/^[\w-]+\.[\w-]+$/.test(t.symbol) || !Array.isArray(t.lots) || !t.lots.length) bad();
  const lots = t.lots.map((l) => {
    const lot = { id: l?.id, date: l?.date, quantity: l?.quantity, price: l?.price, feesCents: l?.feesCents };
    if (!rules.id(lot.id) || Object.keys(validateLot(lot, '9999-12-31')).length) bad();
    return lot;
  });
  if (lots.reduce((a, l) => a + l.quantity, 0) > MAX_QUANTITY) bad();
  const entries = Object.entries(t.prices ?? {});
  if (entries.some(([date, price]) => !isValidISO(date) || !rules.positive(price) || price > MAX_PRICE)) bad();
  let plan;
  if (t.plan !== undefined) {
    plan = { amountCents: t.plan?.amountCents, feesCents: t.plan?.feesCents, day: t.plan?.day, next: t.plan?.next };
    if (Object.keys(validatePlan(plan)).length) bad();
  }
  return { ...(plan && { plan }), isin: t.isin, symbol: t.symbol, lots, prices: Object.fromEntries(entries), lastFetch: isValidISO(t.lastFetch) ? t.lastFetch : '' };
}

function clean(list, kind) {
  if (!Array.isArray(list)) fail(`Sezione "${LABELS[kind]}" mancante o non valida.`);
  const seen = new Set();
  return list.map((record, index) => {
    const where = `${LABELS[kind]}, elemento ${index + 1}`;
    if (!record || typeof record !== 'object') fail(`Dato non valido (${where}).`);
    const out = {};
    for (const [field, rule] of Object.entries(SCHEMAS[kind])) {
      const test = typeof rule === 'function' ? rule : rules[rule];
      if (!test(record[field])) fail(`Campo "${field}" non valido (${where}).`);
      out[field] = record[field];
    }
    if (kind === 'snapshots' && out.entityType === 'investment') {
      if (!rules.nonNegative(record.capitalCents)) fail(`Capitale investito non valido (${where}).`);
      out.capitalCents = record.capitalCents;
    }
    if (kind === 'investments' && record.tracking !== undefined) out.tracking = cleanTracking(record.tracking, where);
    if (seen.has(out.id)) fail(`ID duplicato (${where}).`);
    seen.add(out.id);
    return out;
  });
}

function checkReferences(d) {
  const byId = (list) => new Map(list.map((x) => [x.id, x]));
  const accounts = byId(d.accounts);
  const investments = byId(d.investments);
  const categories = byId(d.categories);

  const days = new Set();
  for (const s of d.snapshots) {
    const owner = s.entityType === 'account' ? accounts : investments;
    if (!owner.has(s.entityId)) fail('Lo storico saldi fa riferimento a un conto o investimento inesistente.');
    const key = `${s.entityId}@${s.date}`;
    if (s.id !== key || days.has(key)) fail('Lo storico saldi contiene rilevazioni incoerenti o doppie.');
    days.add(key);
  }
  const withSnapshot = new Set(d.snapshots.map((s) => s.entityId));
  if (d.accounts.some((a) => !a.archived && !withSnapshot.has(a.id))) fail('Un conto è privo di saldo.');
  if (d.investments.some((i) => !withSnapshot.has(i.id))) fail('Un investimento è privo di valore.');

  for (const t of d.transactions) {
    if (!accounts.has(t.accountId)) fail(`Il movimento "${t.description}" usa un conto inesistente.`);
    if (t.type === 'transfer') {
      if (!accounts.has(t.toAccountId) || t.toAccountId === t.accountId) fail(`Trasferimento "${t.description}" non valido.`);
      if (t.categoryId !== '') fail(`Il trasferimento "${t.description}" non può avere una categoria.`);
    } else if (categories.get(t.categoryId)?.type !== t.type || t.toAccountId !== '') {
      fail(`Il movimento "${t.description}" ha categoria o conti incoerenti.`);
    }
  }
}

/** Restituisce { ok, data, summary } oppure { ok:false, error }. Non scrive nulla. */
export function parseBackup(jsonText) {
  try {
    let raw;
    try { raw = JSON.parse(jsonText); } catch { fail('Il file non è un JSON valido.'); }
    if (raw?.app !== APP_ID) fail('Questo file non è un backup di questa applicazione.');
    if (!Number.isInteger(raw.schemaVersion) || raw.schemaVersion < 1) fail('Versione del backup non riconosciuta.');
    if (raw.schemaVersion > SCHEMA_VERSION) fail('Il backup è stato creato con una versione più recente: aggiorna l\'applicazione.');
    const data = {};
    for (const kind of LISTS) data[kind] = clean(raw.data?.[kind], kind);
    checkReferences(data);
    const s = raw.data.settings ?? {};
    data.settings = {
      ...DEFAULT_SETTINGS,
      theme: ['system', 'light', 'dark'].includes(s.theme) ? s.theme : 'system',
      recentCount: Number.isInteger(s.recentCount) && s.recentCount >= 5 && s.recentCount <= 10 ? s.recentCount : 8,
      defaultAccountId: data.accounts.some((a) => a.id === s.defaultAccountId && !a.archived) ? s.defaultAccountId : '',
      lastBackupAt: rules.str(s.lastBackupAt) ? s.lastBackupAt : '',
    };
    return {
      ok: true,
      data,
      summary: {
        exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '',
        accounts: data.accounts.filter((a) => !a.archived).length,
        transactions: data.transactions.length,
        investments: data.investments.length,
        categories: data.categories.length,
      },
    };
  } catch (error) {
    if (!(error instanceof BackupError)) throw error;
    return { ok: false, error: error.message };
  }
}
