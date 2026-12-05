/** Prove di carico e casi ostili. Generatore con seme fisso: i risultati sono ripetibili. */
import { describe, it, expect, vi } from 'vitest';
import { parseAmount, formatMoney, centsToInput, MAX_CENTS } from '../src/core/money.js';
import * as F from '../src/core/finance.js';
import { amountCents, validISIN } from '../src/core/tracking.js';
import { createRepository } from '../src/data/repository.js';
import { memoryAdapter } from '../src/data/db.js';
import { createBackup, parseBackup } from '../src/data/backup.js';

let seed = 12345;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const int = (n) => Math.floor(rnd() * n);
const pick = (list) => list[int(list.length)];
const date = () => `${2024 + int(3)}-${String(1 + int(12)).padStart(2, '0')}-${String(1 + int(28)).padStart(2, '0')}`;
const acc = { name: 'C', bank: 'B', type: 'Altro', color: '#257de0', icon: 'wallet' };
const etf = { name: 'E', type: 'ETF', platform: 'P' };
const ISIN = { isin: 'IE00B4L5Y983', symbol: 'SPPW.XETRA' };
const lot = (o) => ({ quantity: 1_000_000, price: 450_000, feesCents: 0, date: '2026-01-02', ...o });
const fresh = async () => { const r = createRepository(memoryAdapter()); await r.init(); return r; };
const roundTrip = (repo) => parseBackup(JSON.stringify(createBackup(repo.state)));

describe('carico', () => {
  it('importi: 100.000 andate e ritorni senza perdere un centesimo', () => {
    for (let i = 0; i < 100_000; i++) {
      const c = int(2_000_000_000) - 1_000_000_000;
      expect(parseAmount(centsToInput(c), { allowNegative: true })).toBe(c);
      if (i % 10 === 0) expect(parseAmount(formatMoney(c), { allowNegative: true })).toBe(c);
    }
  });

  it('50.000 movimenti: totali identici a un conteggio indipendente', () => {
    const list = Array.from({ length: 50_000 }, (_, i) => {
      const type = pick(['income', 'expense', 'transfer']);
      return { id: `t${i}`, type, amountCents: 1 + int(1_000_000), date: date(), categoryId: `c${int(12)}`,
        accountId: `a${int(5)}`, toAccountId: type === 'transfer' ? 'a9' : '', description: 'x', notes: '', createdAt: `${i}` };
    });
    const expected = { income: 0n, expense: 0n };
    for (const t of list) if (t.type !== 'transfer') expected[t.type] += BigInt(t.amountCents);
    const start = performance.now();
    const totals = F.totals(list);
    const series = F.monthlySeries(list);
    const cats = F.byCategory(list, 'expense');
    F.sortByDateDesc(list);
    F.filterTransactions(list, { search: 'x', accountId: 'a1', from: '2025-01-01' });
    expect(performance.now() - start).toBeLessThan(1500);
    expect(BigInt(totals.income)).toBe(expected.income);
    expect(BigInt(totals.expense)).toBe(expected.expense);
    expect(series.reduce((a, m) => a + m.expense, 0)).toBe(totals.expense);
    expect(cats.reduce((a, c) => a + c.total, 0)).toBe(totals.expense);
    expect(cats.reduce((a, c) => a + c.share, 0)).toBeCloseTo(100, 6);
  });

  it('1.500 operazioni a caso: il backup resta sempre valido e il patrimonio coerente', async () => {
    const repo = await fresh();
    const ignore = (p) => p.catch((e) => { if (!e.errors) throw e; }); // rifiuti di validazione: previsti
    for (let i = 0; i < 1500; i++) {
      const s = repo.state;
      const a = s.accounts.length ? pick(s.accounts).id : undefined;
      const inv = s.investments.length ? pick(s.investments) : undefined;
      const t = s.transactions.length ? pick(s.transactions) : undefined;
      const type = pick(['income', 'expense', 'transfer']);
      await ignore(pick([
        () => repo.saveAccount(acc, { valueCents: int(100000) - 5000, date: date() }),
        () => (a ? repo.setBalance(a, { valueCents: int(100000), date: date() }) : Promise.resolve()),
        () => (a ? repo.deleteAccount(a, { withTransactions: rnd() < 0.5 }) : Promise.resolve()),
        () => repo.saveTransaction({ id: rnd() < 0.3 ? t?.id : undefined, type, amountCents: int(5000), description: 'd', date: date(),
          accountId: a, toAccountId: s.accounts.length ? pick(s.accounts).id : '', categoryId: pick(s.categories)?.id }),
        () => (t ? repo.deleteTransaction(t.id) : Promise.resolve()),
        () => repo.deleteCategory(pick(s.categories)?.id, pick(s.categories)?.id),
        () => repo.saveInvestment(etf, { capitalCents: int(100000), valueCents: int(100000), date: date() }),
        () => repo.addTrackedInvestment(etf, ISIN, lot({ date: date(), quantity: 1 + int(9_000_000) })),
        () => (inv?.tracking ? repo.addLot(inv.id, lot({ date: date() })) : Promise.resolve()),
        () => (inv?.tracking ? repo.removeLot(inv.id, pick(inv.tracking.lots).id) : Promise.resolve()),
        () => repo.applyPrices(ISIN.symbol, { [date()]: 1 + int(900000) }, '2026-12-05'),
        () => (inv ? repo.deleteInvestment(inv.id) : Promise.resolve()),
      ])());
      if (i % 100 === 99) {
        const check = roundTrip(repo);
        expect(check.error).toBeUndefined();
        const w = F.wealth(repo.state);
        expect(w.total).toBe(w.liquidity + w.invested);
        const last = F.wealthHistory(repo.state).at(-1);
        if (last) expect(last.total).toBe(w.total);
      }
    }
  }, 60_000);
});

describe('operazioni simultanee', () => {
  it('nessun acquisto o prezzo va perso', async () => {
    const adapter = memoryAdapter();
    const slow = { ...adapter, write: async (ops) => { await new Promise((r) => setTimeout(r, 3)); await adapter.write(ops); } };
    const repo = createRepository(slow);
    await repo.init();
    const id = await repo.addTrackedInvestment(etf, ISIN, lot());
    await Promise.all([
      ...Array.from({ length: 10 }, () => repo.addLot(id, lot())),
      repo.applyPrices(ISIN.symbol, { '2026-02-02': 500_000 }, '2026-12-05'),
      repo.setManualPrice(id, { price: 510_000, date: '2026-03-02' }),
    ]);
    const t = repo.state.investments[0].tracking;
    expect(t.lots).toHaveLength(11);
    expect(Object.keys(t.prices)).toHaveLength(2);
  });
  it('modificare un movimento già eliminato non lo fa ricomparire', async () => {
    const repo = await fresh();
    const a = await repo.saveAccount(acc, { valueCents: 0, date: '2026-01-01' });
    const record = { type: 'expense', amountCents: 5, description: 'd', date: '2026-01-02', accountId: a, categoryId: 'exp-casa' };
    const id = await repo.saveTransaction(record);
    await repo.deleteTransaction(id);
    await expect(repo.saveTransaction({ ...record, id })).rejects.toThrow();
    expect(repo.state.transactions).toHaveLength(0);
  });
});

describe('dati ostili', () => {
  it('importi enormi nelle quote vengono rifiutati, non salvati', async () => {
    const repo = await fresh();
    await expect(repo.addTrackedInvestment(etf, ISIN, lot({ quantity: 9e15, price: 9e15 }))).rejects.toThrow();
    await expect(repo.addTrackedInvestment(etf, ISIN, lot({ quantity: 1e15, price: 1e9 }))).rejects.toThrow();
    expect(repo.state.investments).toHaveLength(0);
  });
  it('20.000 backup alterati: mai un errore imprevisto', async () => {
    const repo = await fresh();
    const a = await repo.saveAccount(acc, { valueCents: 10, date: '2026-01-01' });
    await repo.saveTransaction({ type: 'expense', amountCents: 5, description: 'd', date: '2026-01-02', accountId: a, categoryId: 'exp-casa' });
    await repo.addTrackedInvestment(etf, ISIN, lot());
    const good = JSON.stringify(createBackup(repo.state));
    const junk = [null, 0, -1, 1.5, 1e300, '', 'x', [], {}, [null], true, '<img src=x onerror=1>', ['IE00B4L5Y983'], 'a'.repeat(9000), { toString: 1 }];
    for (let i = 0; i < 20_000; i++) {
      const copy = JSON.parse(good);
      let node = copy;
      for (;;) {
        const keys = Object.keys(node);
        const key = pick(keys);
        if (node[key] && typeof node[key] === 'object' && Object.keys(node[key]).length && rnd() < 0.8) { node = node[key]; continue; }
        if (rnd() < 0.2) delete node[key]; else node[key] = pick(junk);
        break;
      }
      const result = parseBackup(JSON.stringify(copy));
      // se accettato, deve essere davvero utilizzabile
      if (result.ok && i % 10 === 0) {
        const other = await fresh();
        await other.replaceAll(result.data);
        F.wealth(other.state);
        F.wealthHistory(other.state);
        F.monthlySeries(other.state.transactions);
      }
    }
    expect(validISIN(['IE00B4L5Y983'])).toBe(false);
    expect(amountCents(1, 1)).toBe(0);
    expect(MAX_CENTS).toBeGreaterThan(0);
  }, 60_000);
});

describe('errori del servizio prezzi', () => {
  async function run(responder) {
    vi.stubGlobal('location', { hostname: 'localhost' });
    const calls = [];
    vi.stubGlobal('fetch', async (url) => { calls.push(url); return responder(url); });
    const { refreshPrices } = await import('../src/app/refreshPrices.js');
    const repo = await fresh();
    await repo.saveSettings({ apiKey: 'k' });
    await repo.addTrackedInvestment(etf, { ...ISIN, symbol: 'ROTTO.XETRA' }, lot());
    await repo.addTrackedInvestment(etf, ISIN, lot());
    const result = await refreshPrices(repo);
    vi.unstubAllGlobals();
    return { repo, result, calls };
  }
  const ok = () => new Response(JSON.stringify([{ date: '2026-02-02', close: 50 }]));

  it('uno strumento non trovato non blocca gli altri', async () => {
    const { repo, result, calls } = await run((url) => (url.includes('ROTTO') ? new Response('', { status: 404 }) : ok()));
    expect(calls).toHaveLength(2);
    expect(result.error).toContain('ROTTO.XETRA');
    expect(repo.state.investments.find((i) => i.tracking.symbol === ISIN.symbol).tracking.prices['2026-02-02']).toBe(500_000);
  });
  it('con chiave errata o limite esaurito si ferma subito', async () => {
    for (const status of [401, 402, 429]) {
      const { calls, result } = await run(() => new Response('', { status }));
      expect(calls).toHaveLength(1);
      expect(result.error).toBeTruthy();
    }
  });
  it('risposte assurde o rete assente non rompono nulla', async () => {
    for (const body of ['<html>', '{}', 'null', '[null]', '[{"date":"2026-02-02","close":"abc"}]', '[{"date":"2026-99-99","close":5}]', '[{"date":"2026-02-02","close":1e300}]']) {
      const { repo } = await run(() => new Response(body));
      expect(roundTrip(repo).error, body).toBeUndefined();
    }
    const { result } = await run(() => { throw new TypeError('offline'); });
    expect(result.error).toContain('non raggiungibile');
  });
});
