/**
 * Unico punto che modifica i dati. Valida, scrive in modo atomico,
 * ricarica lo stato in memoria e avvisa l'interfaccia.
 */
import { DEFAULT_CATEGORIES, DEFAULT_SETTINGS, INVESTMENT_OPS, IMPORT_SOURCES, AUTO_ACCOUNTS } from '../core/constants.js';
import * as V from '../core/validation.js';
import { buildSeries, validateLot, validatePlan, nextMonthly, validISIN, MAX_QUANTITY } from '../core/tracking.js';
import { todayISO, isValidISO } from '../core/dates.js';
import { STORES } from './db.js';
import { normalizeRuleText, ruleChanges } from '../core/insights.js';
import { MAX_CENTS } from '../core/money.js';

export class ValidationError extends Error {
  constructor(errors) {
    super(Object.values(errors)[0]);
    this.errors = errors;
  }
}

const check = (errors) => { if (Object.keys(errors).length) throw new ValidationError(errors); };
const put = (store, value) => ({ type: 'put', store, value });
const del = (store, id) => ({ type: 'delete', store, id });
const now = () => new Date().toISOString();
export const newId = () => globalThis.crypto?.randomUUID?.()
  ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const snapshotId = (entityId, date) => `${entityId}@${date}`;
const text = (v) => (v ?? '').trim();

export function createRepository(adapter, { onExternalChange } = {}) {
  let state = null;
  const listeners = new Set();
  const channel = typeof BroadcastChannel === 'function' && adapter.persistent
    ? new BroadcastChannel('finanze-personali') : null;

  async function reload() {
    const data = await adapter.readAll();
    // IndexedDB restituisce i record in ordine di ID: li rimettiamo in ordine di creazione
    const byCreation = (a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? '');
    data.accounts.sort(byCreation);
    data.investments.sort(byCreation);
    data.imports.sort((a, b) => b.importedAt.localeCompare(a.importedAt));
    state = { ...data, settings: { ...DEFAULT_SETTINGS, ...data.settings[0] } };
    listeners.forEach((fn) => fn(state));
  }

  async function commit(ops) {
    await adapter.write(ops);
    await reload();
    channel?.postMessage('changed');
  }

  if (channel) channel.onmessage = async () => { await reload(); onExternalChange?.(); };

  const defaultsOps = () => [
    ...DEFAULT_CATEGORIES.map((c) => put('categories', { ...c })),
    put('settings', { ...DEFAULT_SETTINGS }),
  ];

  const find = (store, id) => state[store].find((x) => x.id === id);
  /** Record da modificare; se è stato eliminato nel frattempo (altra scheda) non va ricreato. */
  const existing = (store, id) => {
    if (!id) return null;
    const record = find(store, id);
    if (!record || record.archived) throw new Error('Questo elemento è stato eliminato nel frattempo. Chiudi la finestra.');
    return record;
  };

  const repo = {
    persistent: adapter.persistent,
    get state() { return state; },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },

    async init() {
      const data = await adapter.readAll();
      if (!data.settings.length) await adapter.write(defaultsOps()); // primo avvio
      await reload();
    },

    /* ---------- conti ---------- */
    async saveAccount(input, balance) {
      check({ ...V.validateAccount(input), ...(balance ? V.validateBalance(balance) : {}) });
      const old = existing('accounts', input.id);
      if (!old && !balance) throw new ValidationError({ balance: 'Inserisci il saldo attuale.' });
      const account = {
        id: old?.id ?? newId(), name: text(input.name), bank: text(input.bank), type: input.type,
        color: input.color, icon: input.icon, description: text(input.description),
        archived: false, createdAt: old?.createdAt ?? now(), updatedAt: now(),
      };
      const ops = [put('accounts', account)];
      // gli investimenti collegati per nome seguono il conto rinominato (se il nome non è condiviso)
      if (old && old.name !== account.name && !state.accounts.some((a) => a.id !== old.id && a.name === old.name)) {
        ops.push(...state.investments.filter((i) => i.platform === old.name).map((i) => put('investments', { ...i, platform: account.name })));
      }
      if (balance) ops.push(put('snapshots', {
        id: snapshotId(account.id, balance.date), entityType: 'account', entityId: account.id,
        date: balance.date, valueCents: balance.valueCents, recordedAt: now(),
      }));
      await commit(ops);
      return account.id;
    },

    async setBalance(accountId, balance) {
      check(V.validateBalance(balance));
      const account = find('accounts', accountId);
      if (!account) throw new Error('Conto inesistente');
      // un conto eliminato (archiviato) non ha più saldi: un saldo resterebbe orfano
      if (account.archived) throw new ValidationError({ balance: 'Il conto è stato eliminato.' });
      await commit([put('snapshots', {
        id: snapshotId(accountId, balance.date), entityType: 'account', entityId: accountId,
        date: balance.date, valueCents: balance.valueCents, recordedAt: now(),
      })]);
    },

    /**
     * Elimina un conto e il suo storico saldi. Se restano movimenti collegati,
     * il conto viene archiviato (il nome resta visibile nello storico).
     */
    async deleteAccount(id, { withTransactions = false } = {}) {
      const account = find('accounts', id);
      if (!account) return;
      const linked = (t) => t.accountId === id || t.toAccountId === id;
      const ops = state.snapshots.filter((s) => s.entityId === id).map((s) => del('snapshots', s.id));
      const removed = withTransactions ? state.transactions.filter(linked) : [];
      ops.push(...removed.map((t) => del('transactions', t.id)));
      // le operazioni su titoli importate seguono i movimenti del conto
      const trades = state.investmentOps.filter((o) => o.accountId === id);
      if (withTransactions) ops.push(...trades.map((o) => del('investmentOps', o.id)));
      const keeps = !withTransactions && (state.transactions.some(linked) || trades.length > 0);
      ops.push(keeps ? put('accounts', { ...account, archived: true, updatedAt: now() }) : del('accounts', id));
      if (!keeps) ops.push(...state.imports.filter((b) => b.accountId === id).map((b) => del('imports', b.id)));
      if (state.settings.defaultAccountId === id) ops.push(put('settings', { ...state.settings, defaultAccountId: '' }));
      const remaining = state.transactions.filter((t) => !removed.includes(t));
      ops.push(...orphanOps(removed, remaining, id));
      await commit(ops);
    },

    /** Rimuove una rilevazione dallo storico (ne resta sempre almeno una). */
    async deleteSnapshot(id) {
      const snap = find('snapshots', id);
      if (!snap) return;
      if (state.snapshots.filter((s) => s.entityId === snap.entityId).length <= 1) {
        throw new ValidationError({ balance: 'Deve restare almeno una rilevazione.' });
      }
      await commit([del('snapshots', id)]);
    },

    /* ---------- movimenti ---------- */
    async saveTransaction(input) {
      const old = existing('transactions', input.id);
      // un conto eliminato resta selezionabile solo per i movimenti che già lo usano
      const accounts = state.accounts.filter((a) => !a.archived || a.id === old?.accountId || a.id === old?.toAccountId);
      check(V.validateTransaction(input, { accounts, categories: state.categories }));
      const transfer = input.type === 'transfer';
      const t = {
        id: old?.id ?? newId(), type: input.type, amountCents: input.amountCents,
        description: text(input.description), categoryId: transfer ? '' : input.categoryId,
        accountId: input.accountId, toAccountId: transfer ? input.toAccountId : '',
        date: input.date, notes: text(input.notes),
        ...(old?.importId ? { importId: old.importId, importBatch: old.importBatch } : {}),
        createdAt: old?.createdAt ?? now(), updatedAt: now(),
      };
      const ops = [put('transactions', t)];
      if (old) ops.push(...orphanOps([old], state.transactions.map((x) => (x.id === t.id ? t : x))));
      await commit(ops);
      return t.id;
    },

    async deleteTransaction(id) {
      const old = find('transactions', id);
      if (!old) return;
      await commit([del('transactions', id), ...orphanOps([old], state.transactions.filter((t) => t.id !== id))]);
    },

    /* ---------- categorie ---------- */
    async saveCategory(input) {
      const old = existing('categories', input.id);
      const name = text(input.name);
      const type = old?.type ?? input.type;
      if (!name) throw new ValidationError({ name: 'Inserisci il nome della categoria.' });
      if (!['income', 'expense'].includes(type)) throw new ValidationError({ type: 'Tipo non valido.' });
      if (state.categories.some((c) => c.id !== old?.id && c.type === type
        && c.name.toLocaleLowerCase('it') === name.toLocaleLowerCase('it'))) {
        throw new ValidationError({ name: 'Esiste già una categoria con questo nome.' });
      }
      await commit([put('categories', { id: old?.id ?? newId(), name, type, color: input.color })]);
    },

    /** Una categoria in uso può essere eliminata solo spostando i movimenti. */
    async deleteCategory(id, replacementId) {
      const category = find('categories', id);
      if (!category) return;
      const used = state.transactions.filter((t) => t.categoryId === id);
      const replacement = find('categories', replacementId);
      if (used.length && (!replacement || replacement.type !== category.type || replacement.id === id)) {
        throw new ValidationError({ replacement: 'Scegli dove spostare i movimenti.' });
      }
      // budget e regole seguono i movimenti nella categoria sostitutiva (o spariscono)
      const budgets = { ...state.settings.budgets };
      if (budgets[id]) {
        if (replacement && category.type === 'expense') budgets[replacement.id] = (budgets[replacement.id] ?? 0) + budgets[id];
        delete budgets[id];
      }
      const rules = state.settings.rules
        .map((r) => (r.categoryId === id ? (replacement ? { ...r, categoryId: replacement.id } : null) : r))
        .filter(Boolean);
      await commit([
        ...used.map((t) => put('transactions', { ...t, categoryId: replacement.id, updatedAt: now() })),
        del('categories', id),
        put('settings', { ...state.settings, budgets, rules, id: 'app' }),
      ]);
    },

    /* ---------- budget ---------- */
    /** Tetto mensile di una categoria di uscita; 0 o vuoto toglie il budget. */
    async setBudget(categoryId, cents) {
      const category = find('categories', categoryId);
      if (!category || category.type !== 'expense') throw new ValidationError({ amount: 'Categoria non valida.' });
      if (!Number.isSafeInteger(cents) || cents < 0 || cents > MAX_CENTS) throw new ValidationError({ amount: 'Inserisci un importo valido.' });
      const budgets = { ...state.settings.budgets };
      if (cents > 0) budgets[categoryId] = cents;
      else delete budgets[categoryId];
      await commit([put('settings', { ...state.settings, budgets, id: 'app' })]);
    },

    /* ---------- regole di categorizzazione ---------- */
    async saveRule(input) {
      const ruleText = normalizeRuleText(input.text);
      const errors = {};
      if (ruleText.length < 2) errors.text = 'Scrivi almeno 2 caratteri.';
      if (!find('categories', input.categoryId)) errors.categoryId = 'Scegli una categoria.';
      const lower = ruleText.toLocaleLowerCase('it');
      if (!errors.text && state.settings.rules.some((r) => r.id !== input.id && r.text.toLocaleLowerCase('it') === lower
        && find('categories', r.categoryId)?.type === find('categories', input.categoryId)?.type)) {
        errors.text = 'Esiste già una regola con questo testo.';
      }
      check(errors);
      const rule = { id: input.id || newId(), text: ruleText, categoryId: input.categoryId };
      const rules = input.id && state.settings.rules.some((r) => r.id === input.id)
        ? state.settings.rules.map((r) => (r.id === input.id ? rule : r))
        : [...state.settings.rules, rule];
      await commit([put('settings', { ...state.settings, rules, id: 'app' })]);
      return rule.id;
    },

    async deleteRule(id) {
      await commit([put('settings', { ...state.settings, rules: state.settings.rules.filter((r) => r.id !== id), id: 'app' })]);
    },

    /** Applica le regole (tutte o solo quelle indicate) ai movimenti già registrati. */
    async applyRules(ruleIds) {
      const rules = ruleIds ? state.settings.rules.filter((r) => ruleIds.includes(r.id)) : state.settings.rules;
      const changes = ruleChanges(state.transactions, rules, state.categories);
      if (changes.length) {
        await commit(changes.map(({ t, categoryId }) => put('transactions', { ...t, categoryId, updatedAt: now() })));
      }
      return changes.length;
    },

    /* ---------- investimenti ---------- */
    async saveInvestment(input, value) {
      check({ ...V.validateInvestment(input), ...(value ? V.validateInvestmentValue(value) : {}) });
      const old = existing('investments', input.id);
      if (!old && !value) throw new ValidationError({ value: 'Inserisci il valore attuale.' });
      const investment = {
        id: old?.id ?? newId(), name: text(input.name), type: input.type, platform: text(input.platform),
        ...(old?.tracking ? { tracking: old.tracking } : {}),
        notes: text(input.notes), createdAt: old?.createdAt ?? now(), updatedAt: now(),
      };
      const ops = [put('investments', investment)];
      if (value) ops.push(put('snapshots', {
        id: snapshotId(investment.id, value.date), entityType: 'investment', entityId: investment.id,
        date: value.date, valueCents: value.valueCents, capitalCents: value.capitalCents, recordedAt: now(),
      }));
      await commit(ops);
      return investment.id;
    },

    async deleteInvestment(id) {
      await commit([
        del('investments', id),
        ...state.snapshots.filter((s) => s.entityId === id).map((s) => del('snapshots', s.id)),
      ]);
    },

    /* ---------- strumenti seguiti per quote ---------- */
    async addTrackedInvestment(input, { isin, symbol }, lot) {
      check({ ...V.validateInvestment(input), ...validateLot(lot, todayISO()) });
      if (!validISIN(isin) || !symbol) throw new ValidationError({ isin: 'Cerca l\'ISIN e scegli la quotazione.' });
      const investment = {
        id: newId(), name: text(input.name), type: input.type, platform: text(input.platform), notes: text(input.notes),
        tracking: { isin, symbol, lots: [{ ...lot, id: newId() }], prices: {}, lastFetch: '' },
        createdAt: now(), updatedAt: now(),
      };
      await commit(trackedOps(investment));
      return investment.id;
    },

    async addLot(id, lot) {
      check(validateLot(lot, todayISO()));
      const inv = tracked(id);
      await commit(trackedOps({ ...inv, tracking: { ...inv.tracking, lots: [...inv.tracking.lots, { ...lot, id: newId() }], lastFetch: '' } }));
    },

    async removeLot(id, lotId) {
      const inv = tracked(id);
      const lots = inv.tracking.lots.filter((l) => l.id !== lotId);
      if (!lots.length) throw new ValidationError({ quantity: 'Deve restare almeno un acquisto.' });
      await commit(trackedOps({ ...inv, tracking: { ...inv.tracking, lots } }));
    },

    async setManualPrice(id, { price, date }) {
      check(validateLot({ quantity: 1, feesCents: 0, price, date }, todayISO()));
      const inv = tracked(id);
      await commit(trackedOps({ ...inv, tracking: { ...inv.tracking, prices: { ...inv.tracking.prices, [date]: price } } }));
    },

    /** Imposta (o rimuove, con null) il piano di acquisto mensile. */
    async setPlan(id, plan) {
      if (plan) check(validatePlan(plan));
      const inv = tracked(id);
      const { plan: _old, ...tracking } = inv.tracking;
      await commit([put('investments', { ...inv, tracking: plan ? { ...tracking, plan } : tracking, updatedAt: now() })]);
    },

    /** Registra la rata del PAC (o la salta con lot = null) e passa al mese successivo. */
    async closePlanInstalment(id, expected, lot) {
      if (lot) check(validateLot(lot, todayISO()));
      const inv = tracked(id);
      const { plan } = inv.tracking;
      if (!plan || plan.next !== expected) throw new Error('Questa rata è già stata gestita. Chiudi la finestra.');
      const tracking = { ...inv.tracking, plan: { ...plan, next: nextMonthly(plan.next, plan.day) } };
      if (lot) Object.assign(tracking, { lots: [...tracking.lots, { ...lot, id: newId() }], lastFetch: '' });
      await commit(trackedOps({ ...inv, tracking }));
    },

    /** Prezzi scaricati per un simbolo: aggiorna tutti gli investimenti che lo usano. */
    async applyPrices(symbol, prices, fetchedOn, since = '') {
      const ops = state.investments.filter((i) => i.tracking?.symbol === symbol).flatMap((i) => trackedOps({
        ...i, tracking: {
          ...i.tracking, prices: { ...i.tracking.prices, ...prices },
          // un acquisto più vecchio aggiunto durante lo scarico richiede un'altra richiesta
          lastFetch: !i.tracking.lastFetch && since && i.tracking.lots.some((l) => l.date < since) ? '' : fetchedOn,
        },
      }));
      if (ops.length) await commit(ops);
    },

    /* ---------- importazione da file della banca ---------- */

    /**
     * Salva in un'unica transazione le scelte fatte nell'anteprima.
     * Non scrive rilevazioni di saldo. I movimenti sostituiti restano nello storico
     * dell'importazione, così l'annullamento li rimette al loro posto.
     */
    async importStatement({ source, accountId, fileName = '', holderName, transactions = [], operations = [], replaceIds = [], ibanAccounts = {} }) {
      const account = find('accounts', accountId);
      if (!account || account.archived) throw new Error('Scegli un conto valido per l\'importazione.');
      if (!Object.hasOwn(IMPORT_SOURCES, source)) throw new Error('Banca non riconosciuta.');
      const batchId = newId();
      const stamp = now();
      // conti automatici ("Altri conti a mio nome", "Contanti") richiesti dall'anteprima
      const created = [];
      const real = {};
      const resolve = (id) => {
        if (!Object.hasOwn(AUTO_ACCOUNTS, id)) return id;
        if (!real[id]) {
          const def = AUTO_ACCOUNTS[id];
          const same = state.accounts.find((a) => !a.archived && a.name === def.name && a.type === def.type);
          if (same) real[id] = same.id;
          else {
            const account = { id: newId(), ...def, color: '#64748b', icon: id === '@contanti' ? 'banknote' : 'landmark', archived: false, createdAt: stamp, updatedAt: stamp };
            created.push(account);
            real[id] = account.id;
          }
        }
        return real[id];
      };
      transactions = transactions.map((t) => ({ ...t, accountId: resolve(t.accountId), toAccountId: t.toAccountId && resolve(t.toAccountId) }));
      const accounts = [...state.accounts.filter((a) => !a.archived), ...created];
      const missing = DEFAULT_CATEGORIES.filter((d) => !state.categories.some((c) => c.id === d.id));
      const categories = [...state.categories, ...missing];
      const known = new Set([...state.transactions, ...state.investmentOps].map((x) => x.importId).filter(Boolean));

      const txs = transactions.filter((t) => !known.has(t.importId)).map((input, index) => {
        const errors = V.validateTransaction(input, { accounts, categories });
        if (Object.keys(errors).length) throw new ValidationError({ [`row${index}`]: `${input.description}: ${Object.values(errors)[0]}` });
        const transfer = input.type === 'transfer';
        return {
          id: newId(), type: input.type, amountCents: input.amountCents,
          description: text(input.description).slice(0, 200), categoryId: transfer ? '' : input.categoryId,
          accountId: input.accountId, toAccountId: transfer ? input.toAccountId : '',
          date: input.date, notes: text(input.notes).slice(0, 2000),
          importId: input.importId, importBatch: batchId, createdAt: stamp, updatedAt: stamp,
        };
      });
      const trades = operations.filter((o) => !known.has(o.importId)).map((o) => {
        const record = {
          id: newId(), importId: o.importId, importBatch: batchId, accountId, date: o.date, kind: o.kind,
          isin: o.isin ?? '', name: text(o.name).slice(0, 200) || 'Titolo', assetClass: o.assetClass ?? '',
          quantity: o.quantity, amountCents: o.amountCents, feeCents: o.feeCents, taxCents: o.taxCents,
          description: text(o.description).slice(0, 200), notes: text(o.notes).slice(0, 2000), createdAt: stamp,
        };
        if (!Object.hasOwn(INVESTMENT_OPS, record.kind) || !isValidISO(record.date)
          || ![record.quantity, record.amountCents, record.feeCents, record.taxCents].every(Number.isSafeInteger)) {
          throw new ValidationError({ operation: `Operazione su titoli non valida: ${record.description}` });
        }
        return record;
      });
      const replaced = state.transactions.filter((t) => replaceIds.includes(t.id) && !t.importBatch);
      const used = new Set(txs.map((t) => t.categoryId));
      const usedAccounts = new Set(txs.flatMap((t) => [t.accountId, t.toAccountId]));
      const newAccounts = created.filter((a) => usedAccounts.has(a.id));
      const ops = [
        ...newAccounts.flatMap((a) => [put('accounts', a), put('snapshots', {
          id: snapshotId(a.id, todayISO()), entityType: 'account', entityId: a.id, date: todayISO(), valueCents: 0, recordedAt: stamp,
        })]),
        ...missing.filter((c) => used.has(c.id)).map((c) => put('categories', { ...c })),
        ...txs.map((t) => put('transactions', t)),
        ...trades.map((o) => put('investmentOps', o)),
        ...replaced.map((t) => del('transactions', t.id)),
        put('imports', {
          id: batchId, source, accountId, fileName: text(fileName).slice(0, 200), importedAt: stamp,
          transactions: txs.length, operations: trades.length, replaced, createdAccounts: newAccounts.map((a) => a.id),
        }),
      ];
      const learned = Object.fromEntries(Object.entries(ibanAccounts).filter(([iban, id]) => /^[A-Z0-9]{15,34}$/.test(iban) && accounts.some((a) => a.id === id)));
      const holder = holderName === undefined ? state.settings.holderName : text(holderName).slice(0, 200);
      ops.push(put('settings', { ...state.settings, holderName: holder, ibanAccounts: { ...state.settings.ibanAccounts, ...learned }, id: 'app' }));
      const remaining = [...state.transactions.filter((t) => !replaced.includes(t)), ...txs];
      ops.push(...orphanOps(replaced, remaining));
      await commit(ops);
      return { batchId, transactions: txs.length, operations: trades.length, replaced: replaced.length, createdAccounts: newAccounts.length };
    },

    /** Annulla un'importazione: toglie ciò che ha aggiunto e rimette i movimenti sostituiti. */
    async undoImport(batchId) {
      const batch = find('imports', batchId);
      if (!batch) return { restored: 0, lost: 0 };
      const accountIds = new Set(state.accounts.map((a) => a.id));
      const restorable = (batch.replaced ?? []).filter((t) => accountIds.has(t.accountId)
        && (!t.toAccountId || accountIds.has(t.toAccountId))
        && (t.type === 'transfer' || state.categories.some((c) => c.id === t.categoryId)));
      const removed = state.transactions.filter((t) => t.importBatch === batchId);
      const remaining = [...state.transactions.filter((t) => t.importBatch !== batchId), ...restorable];
      // i conti creati da questa importazione spariscono se nessun altro movimento li usa
      // e il saldo non è stato cambiato a mano (resta solo lo 0 iniziale)
      const otherBatches = state.imports.filter((b) => b.id !== batchId);
      const dropAccounts = (batch.createdAccounts ?? []).filter((id) => find('accounts', id)
        && !remaining.some((t) => t.accountId === id || t.toAccountId === id)
        && !state.investmentOps.some((o) => o.accountId === id && o.importBatch !== batchId)
        && !otherBatches.some((b) => b.accountId === id)
        && state.snapshots.filter((s) => s.entityId === id).every((s) => s.valueCents === 0));
      await commit([
        ...dropAccounts.flatMap((id) => [del('accounts', id), ...state.snapshots.filter((s) => s.entityId === id).map((s) => del('snapshots', s.id))]),
        ...removed.map((t) => del('transactions', t.id)),
        ...state.investmentOps.filter((o) => o.importBatch === batchId).map((o) => del('investmentOps', o.id)),
        ...restorable.map((t) => put('transactions', t)),
        del('imports', batchId),
        ...orphanOps(removed, remaining),
      ]);
      return { restored: restorable.length, lost: (batch.replaced?.length ?? 0) - restorable.length };
    },

    /* ---------- impostazioni e dati ---------- */
    async saveSettings(patch) {
      await commit([put('settings', { ...state.settings, ...patch, id: 'app' })]);
    },

    /** Sostituisce tutti i dati con quelli di un backup già validato. */
    async replaceAll(data) {
      await commit([
        ...STORES.map((store) => ({ type: 'clear', store })),
        ...STORES.filter((s) => s !== 'settings').flatMap((s) => data[s].map((v) => put(s, v))),
        put('settings', { ...DEFAULT_SETTINGS, ...data.settings, apiKey: state.settings.apiKey, id: 'app' }),
      ]);
    },

    /** Ripristina preferenze e categorie predefinite; non tocca conti, movimenti, investimenti. */
    async restoreDefaults() {
      const missing = DEFAULT_CATEGORIES.filter((d) => !state.categories.some(
        (c) => c.id === d.id || (c.type === d.type && c.name.toLocaleLowerCase('it') === d.name.toLocaleLowerCase('it'))));
      await commit([
        ...missing.map((c) => put('categories', { ...c })),
        put('settings', {
          ...DEFAULT_SETTINGS, lastBackupAt: state.settings.lastBackupAt, apiKey: state.settings.apiKey,
          holderName: state.settings.holderName, ibanAccounts: state.settings.ibanAccounts,
          budgets: state.settings.budgets, rules: state.settings.rules,
        }),
      ]);
    },

    async wipe() {
      await commit([...STORES.map((store) => ({ type: 'clear', store })), ...defaultsOps()]);
    },
  };

  function tracked(id) {
    const inv = find('investments', id);
    if (!inv?.tracking) throw new Error('Investimento non trovato');
    return inv;
  }

  /** Lo storico dei valori di uno strumento seguito si ricalcola da acquisti e prezzi. */
  function trackedOps(investment) {
    if (investment.tracking.lots.reduce((a, l) => a + l.quantity, 0) > MAX_QUANTITY) {
      throw new ValidationError({ quantity: 'Troppe quote: il massimo è 1.000.000 per strumento.' });
    }
    return [
      put('investments', { ...investment, updatedAt: now() }),
      ...state.snapshots.filter((s) => s.entityId === investment.id).map((s) => del('snapshots', s.id)),
      ...buildSeries(investment.tracking).map((p) => put('snapshots', {
        id: snapshotId(investment.id, p.date), entityType: 'investment', entityId: investment.id,
        date: p.date, valueCents: p.valueCents, capitalCents: p.capitalCents, recordedAt: now(),
      })),
    ];
  }

  // Una modifica alla volta: ognuna parte dallo stato lasciato dalla precedente.
  let queue = Promise.resolve();
  for (const [name, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(repo))) {
    if (typeof descriptor.value !== 'function' || ['init', 'subscribe'].includes(name)) continue;
    const method = descriptor.value;
    repo[name] = (...args) => {
      const result = queue.then(() => method.apply(repo, args));
      queue = result.catch(() => {});
      return result;
    };
  }

  /** Rimuove i conti archiviati che non hanno più movimenti collegati. */
  function orphanOps(removedOrOld, remaining, skipId) {
    const ids = new Set(removedOrOld.flatMap((t) => [t.accountId, t.toAccountId]).filter(Boolean));
    return [...ids]
      .filter((id) => id !== skipId && find('accounts', id)?.archived
        && !remaining.some((t) => t.accountId === id || t.toAccountId === id)
        && !state.investmentOps.some((o) => o.accountId === id))
      .flatMap((id) => [
        del('accounts', id),
        ...state.snapshots.filter((s) => s.entityId === id).map((s) => del('snapshots', s.id)),
        ...state.imports.filter((b) => b.accountId === id).map((b) => del('imports', b.id)),
      ]);
  }

  return repo;
}
