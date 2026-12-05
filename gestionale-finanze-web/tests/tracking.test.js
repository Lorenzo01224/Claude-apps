import { describe, it, expect } from 'vitest';
import { parsePrice, parseQuantity, amountCents, validISIN, buildSeries } from '../src/core/tracking.js';
import { parseListings, parseCloses } from '../src/data/prices.js';
import { createRepository } from '../src/data/repository.js';
import { memoryAdapter } from '../src/data/db.js';
import { createBackup, parseBackup } from '../src/data/backup.js';
import { investmentSummary } from '../src/core/finance.js';

const ISIN = 'IE00B4L5Y983';
const row = (Code, Exchange, Currency, previousClose) => ({ Code, Exchange, Currency, previousClose, previousCloseDate: '2026-12-04', ISIN, Name: 'SPDR MSCI World UCITS ETF', Type: 'ETF' });
const lot = { quantity: 2_000_000, price: 450_000, feesCents: 100, date: '2026-11-02' };

describe('quote e prezzi', () => {
  it('legge quantità e prezzi senza ambiguità', () => {
    expect(parsePrice('47,416')).toBe(474160);
    expect(parsePrice('47.41')).toBe(474100);
    expect(parsePrice('47.416')).toBeNull();
    expect(parseQuantity('0,512345')).toBe(512345);
    expect(amountCents(3_000_000, 474160)).toBe(14225);
  });
  it('controlla l\'ISIN', () => {
    expect(validISIN(ISIN)).toBe(true);
    expect(validISIN('IE00B4L5Y984')).toBe(false);
  });
  it('tiene solo le quotazioni in euro', () => {
    const list = parseListings([row('SWRD', 'LSE', 'USD', 51.39), row('SPPW', 'XETRA', 'EUR', 47.416), row('SWRD', 'AS', 'EUR', 47.447)], ISIN);
    expect(list.map((l) => l.symbol)).toEqual(['SPPW.XETRA', 'SWRD.AS']);
    expect(parseCloses([{ date: '2026-12-04', close: 47.416 }, { date: 'x', close: 1 }])).toEqual({ '2026-12-04': 474160 });
  });
  it('ricalcola valore e capitale nel tempo', () => {
    const series = buildSeries({ lots: [lot, { ...lot, quantity: 1_000_000, price: 480_000, feesCents: 0, date: '2026-11-20' }], prices: { '2026-11-10': 460_000, '2026-12-04': 474_160 } });
    expect(series.map((p) => [p.date, p.valueCents, p.capitalCents])).toEqual([
      ['2026-11-02', 9000, 9100], ['2026-11-10', 9200, 9100], ['2026-11-20', 13800, 13900], ['2026-12-04', 14225, 13900],
    ]);
  });
  it('un acquisto in un giorno senza borsa non sostituisce l\'ultima chiusura', () => {
    const series = buildSeries({ lots: [{ ...lot, date: '2026-12-05', price: 470_000 }], prices: { '2026-12-04': 474_160 } });
    expect(series).toEqual([expect.objectContaining({ date: '2026-12-05', price: 474_160, valueCents: 9483 })]);
  });
  it('salva, aggiorna e include nel backup senza la chiave', async () => {
    const repo = createRepository(memoryAdapter());
    await repo.init();
    await repo.saveSettings({ apiKey: 'segreta' });
    const id = await repo.addTrackedInvestment({ name: 'World', type: 'ETF', platform: 'Broker' }, { isin: ISIN, symbol: 'SPPW.XETRA' }, lot);
    await repo.applyPrices('SPPW.XETRA', { '2026-12-04': 474_160 }, '2026-12-05');
    expect(investmentSummary(repo.state)).toMatchObject({ capitalCents: 9100, valueCents: 9483, gainCents: 383 });
    await repo.saveInvestment({ ...repo.state.investments[0], name: 'Mondo' });
    expect(repo.state.investments[0].tracking.symbol).toBe('SPPW.XETRA');
    const json = JSON.stringify(createBackup(repo.state));
    expect(json).not.toContain('segreta');
    const parsed = parseBackup(json);
    expect(parsed.ok).toBe(true);
    await repo.replaceAll(parsed.data);
    expect(repo.state.settings.apiKey).toBe('segreta');
    expect(repo.state.investments[0].tracking.lots).toHaveLength(1);
    await expect(repo.removeLot(id, repo.state.investments[0].tracking.lots[0].id)).rejects.toThrow();
  });
  it('accetta ancora i backup della versione precedente', async () => {
    const repo = createRepository(memoryAdapter());
    await repo.init();
    expect(parseBackup(JSON.stringify({ ...createBackup(repo.state), schemaVersion: 1 })).ok).toBe(true);
  });
});
