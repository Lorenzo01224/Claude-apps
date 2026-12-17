import { describe, it, expect } from 'vitest';
import { parseAmount, formatMoney, centsToInput } from '../src/core/money.js';
import { parseDate, formatDate, isValidISO, addMonths } from '../src/core/dates.js';
import * as F from '../src/core/finance.js';
import { validateTransaction } from '../src/core/validation.js';
import { transactionsToCSV } from '../src/core/csv.js';
import { createBackup, parseBackup } from '../src/data/backup.js';
import { createRepository } from '../src/data/repository.js';
import { memoryAdapter } from '../src/data/db.js';

describe('importi', () => {
  it('legge il formato italiano in centesimi', () => {
    expect(parseAmount('1.234,56')).toBe(123456);
    expect(parseAmount('€ 12,5')).toBe(1250);
    expect(parseAmount('12.50')).toBe(1250);
    expect(parseAmount('1.234')).toBe(123400);
    expect(parseAmount('0,10')).toBe(10);
    expect(parseAmount('-45,00', { allowNegative: true })).toBe(-4500);
  });
  it('rifiuta valori ambigui o non validi', () => {
    for (const bad of ['', 'abc', '1,234', '0.500', '12,3,4', '1.23.4', '-5', '1e5', 'Infinity']) expect(parseAmount(bad), bad).toBeNull();
  });
  it('somma senza errori di arrotondamento', () => {
    expect(parseAmount('0,10') + parseAmount('0,20')).toBe(30);
  });
  it('formatta in euro', () => {
    expect(formatMoney(123456).replace(/\s/g, ' ')).toBe('1.234,56 €');
    expect(centsToInput(-5)).toBe('-0,05');
  });
});

describe('date', () => {
  it('usa GG/MM/AAAA', () => {
    expect(parseDate('5/12/2026')).toBe('2026-12-05');
    expect(formatDate('2026-12-05')).toBe('05/12/2026');
    expect(parseDate('31/02/2026')).toBeNull();
    expect(isValidISO('2028-02-29')).toBe(true);
    expect(addMonths('2026-01', -1)).toBe('2025-12');
  });
});

const tx = (over) => ({ id: Math.random().toString(36).slice(2), type: 'expense', amountCents: 100, description: 'x',
  categoryId: 'exp-casa', accountId: 'a', toAccountId: '', date: '2026-11-10', notes: '', createdAt: '', updatedAt: '', ...over });

describe('calcoli', () => {
  const list = [
    tx({ type: 'income', categoryId: 'inc-stipendio', amountCents: 200000 }),
    tx({ amountCents: 30000 }),
    tx({ type: 'transfer', categoryId: '', toAccountId: 'b', amountCents: 99999 }),
    tx({ amountCents: 45000, date: '2026-12-02' }),
  ];
  it('esclude i trasferimenti da entrate e uscite', () => {
    expect(F.totals(list)).toMatchObject({ income: 200000, expense: 75000, net: 125000 });
    expect(F.byCategory(list, 'expense')).toHaveLength(1);
  });
  it('il filtro conto include i trasferimenti in arrivo', () => {
    expect(F.filterTransactions(list, { accountId: 'b' })).toHaveLength(1);
  });
  it('gestisce la percentuale con precedente zero', () => {
    expect(F.change(500, 0)).toEqual({ diff: 500, pct: null });
    expect(F.change(0, 0)).toEqual({ diff: 0, pct: 0 });
    expect(F.change(150, 100)).toEqual({ diff: 50, pct: 50 });
  });
  it('confronta due mesi e segnala i mesi senza dati', () => {
    const c = F.compareMonths(list, '2026-11', '2026-12');
    expect(c.b.expense - c.a.expense).toBe(15000);
    expect(F.compareMonths(list, '2026-10', '2026-11').hasA).toBe(false);
  });
  it('mostra nella serie anche i mesi vuoti', () => {
    const s = F.monthlySeries(list, '2026-10', '2026-12');
    expect(s.map((m) => m.count)).toEqual([0, 2, 1]);
  });
});

async function setup() {
  const repo = createRepository(memoryAdapter());
  await repo.init();
  const acc = (name, valueCents, date = '2026-11-01') => repo.saveAccount(
    { name, bank: name, type: 'Conto corrente', color: '#257de0', icon: 'landmark' }, { valueCents, date });
  const a = await acc('Fineco', 100000);
  const b = await acc('Contanti', 5000);
  return { repo, a, b };
}

describe('regole sui dati', () => {
  it('i movimenti successivi al saldo dichiarato lo aggiornano; il patrimonio distingue gli investimenti', async () => {
    const { repo, a, b } = await setup();
    await repo.saveTransaction(tx({ id: undefined, accountId: a })); // uscita di 1 €
    await repo.saveTransaction(tx({ id: undefined, type: 'income', categoryId: 'inc-stipendio', amountCents: 5000, accountId: a }));
    await repo.saveTransaction(tx({ id: undefined, type: 'transfer', accountId: a, toAccountId: b, categoryId: '' }));
    await repo.saveInvestment({ name: 'ETF', type: 'ETF', platform: 'TR' }, { capitalCents: 20000, valueCents: 22000, date: '2026-11-15' });
    const balances = F.accountsWithBalance(repo.state);
    expect(balances.find((x) => x.id === a)).toMatchObject({ declaredCents: 100000, movementsCents: 4800, balanceCents: 104800 });
    expect(balances.find((x) => x.id === b).balanceCents).toBe(5100);
    expect(F.wealth(repo.state)).toEqual({ liquidity: 109900, invested: 22000, total: 131900 });
    expect(F.investmentSummary(repo.state)).toMatchObject({ gainCents: 2000, gainPct: 10 });
    expect(F.wealthHistory(repo.state).map((p) => [p.date, p.total])).toEqual([
      ['2026-11-01', 105000], ['2026-11-10', 109900], ['2026-11-15', 131900]]);
  });
  it('i movimenti precedenti al saldo dichiarato o con data futura non lo cambiano', async () => {
    const { repo, a } = await setup();
    await repo.saveTransaction(tx({ id: undefined, accountId: a, date: '2026-10-31' }));
    await repo.saveTransaction(tx({ id: undefined, accountId: a, date: '2099-01-01' }));
    expect(F.wealth(repo.state).liquidity).toBe(105000);
  });
  it('un nuovo saldo assorbe i movimenti già registrati, anche nello stesso giorno', async () => {
    const { repo, a } = await setup();
    await repo.saveTransaction(tx({ id: undefined, accountId: a, date: '2026-11-20' }));
    await repo.setBalance(a, { valueCents: 90000, date: '2026-11-20' });
    expect(F.wealth(repo.state).liquidity).toBe(95000);
    await new Promise((r) => setTimeout(r, 5)); // registrato dopo la rilevazione
    await repo.saveTransaction(tx({ id: undefined, accountId: a, date: '2026-11-20' }));
    expect(F.wealth(repo.state).liquidity).toBe(94900);
    expect(F.wealthHistory(repo.state).at(-1).total).toBe(94900);
  });
  it('le operazioni su titoli importate muovono il saldo del conto, non gli investimenti', () => {
    const state = {
      accounts: [{ id: 'a', archived: false }], investments: [], transactions: [],
      snapshots: [{ id: 'a@2026-11-01', entityId: 'a', date: '2026-11-01', valueCents: 100000, recordedAt: '' }],
      investmentOps: [
        { id: 'o1', kind: 'buy', accountId: 'a', date: '2026-11-05', amountCents: -9900, feeCents: -100, taxCents: 0, createdAt: 'x' },
        { id: 'o2', kind: 'coupon', accountId: 'a', date: '2026-11-06', amountCents: 300, feeCents: 0, taxCents: -38, createdAt: 'x' },
        { id: 'o3', kind: 'buy', accountId: 'a', date: '2026-10-01', amountCents: -5000, feeCents: 0, taxCents: 0, createdAt: 'x' },
      ],
    };
    expect(F.wealth(state)).toEqual({ liquidity: 90262, invested: 0, total: 90262 });
    expect(F.wealthHistory(state).map((p) => p.total)).toEqual([100000, 90000, 90262]);
  });
  it('un saldo retrodatato non sostituisce quello più recente', async () => {
    const { repo, a } = await setup();
    await repo.setBalance(a, { valueCents: 1, date: '2026-01-01' });
    expect(F.accountsWithBalance(repo.state).find((x) => x.id === a).balanceCents).toBe(100000);
  });
  it('la modifica conserva data e data di creazione', async () => {
    const { repo, a } = await setup();
    const id = await repo.saveTransaction(tx({ id: undefined, accountId: a, date: '2026-03-04' }));
    const before = repo.state.transactions[0];
    await repo.saveTransaction({ ...before, id, description: 'nuova' });
    expect(repo.state.transactions[0]).toMatchObject({ date: '2026-03-04', createdAt: before.createdAt });
  });
  it('rifiuta movimenti incompleti', async () => {
    const { repo, a } = await setup();
    const errors = validateTransaction({ type: 'transfer', amountCents: 0, description: ' ', accountId: a, toAccountId: a, date: 'x' }, repo.state);
    expect(Object.keys(errors).sort()).toEqual(['amount', 'date', 'description', 'toAccountId']);
    await expect(repo.saveTransaction(tx({ id: undefined, accountId: a, amountCents: NaN }))).rejects.toThrow();
    expect(repo.state.transactions).toHaveLength(0);
  });
  it('eliminando un conto con movimenti lo archivia, poi lo rimuove', async () => {
    const { repo, a } = await setup();
    const id = await repo.saveTransaction(tx({ id: undefined, accountId: a }));
    await repo.deleteAccount(a);
    expect(repo.state.accounts.find((x) => x.id === a).archived).toBe(true);
    expect(F.wealth(repo.state).total).toBe(5000);
    expect(parseBackup(JSON.stringify(createBackup(repo.state))).ok).toBe(true);
    await repo.deleteTransaction(id);
    expect(repo.state.accounts.find((x) => x.id === a)).toBeUndefined();
  });
  it('sposta i movimenti quando si elimina una categoria usata', async () => {
    const { repo, a } = await setup();
    await repo.saveTransaction(tx({ id: undefined, accountId: a }));
    await expect(repo.deleteCategory('exp-casa')).rejects.toThrow();
    await repo.deleteCategory('exp-casa', 'exp-altro');
    expect(repo.state.transactions[0].categoryId).toBe('exp-altro');
  });
});

describe('backup e CSV', () => {
  it('ricostruisce esattamente i dati', async () => {
    const { repo, a } = await setup();
    await repo.saveTransaction(tx({ id: undefined, accountId: a, description: '=SOMMA(A1); "x"' }));
    await repo.saveSettings({ theme: 'dark', recentCount: 5 });
    const json = JSON.stringify(createBackup(repo.state));
    const original = structuredClone(repo.state);
    await repo.wipe();
    expect(repo.state.accounts).toHaveLength(0);
    await repo.replaceAll(parseBackup(json).data);
    expect(repo.state).toEqual(original);
    const csv = transactionsToCSV(repo.state);
    expect(csv).toContain('-1,00');
    expect(csv).toContain(`"'=SOMMA(A1); ""x"""`);
  });
  it('rifiuta file non validi', async () => {
    const { repo, a } = await setup();
    await repo.saveTransaction(tx({ id: undefined, accountId: a }));
    const good = createBackup(repo.state);
    const broken = (change) => { const b = structuredClone(good); change(b.data); return parseBackup(JSON.stringify(b)).ok; };
    expect(parseBackup('{').ok).toBe(false);
    expect(parseBackup('{"app":"altro"}').ok).toBe(false);
    expect(broken((d) => { d.transactions[0].amountCents = 1.5; })).toBe(false);
    expect(broken((d) => { d.transactions[0].accountId = 'zzz'; })).toBe(false);
    expect(broken((d) => { d.accounts[0].color = 'red;x'; })).toBe(false);
    expect(broken((d) => { d.snapshots = []; })).toBe(false);
    expect(broken(() => {})).toBe(true);
  });
});
