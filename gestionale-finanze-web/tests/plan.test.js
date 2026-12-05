import { describe, it, expect } from 'vitest';
import { nextMonthly, planProposal, validatePlan } from '../src/core/tracking.js';
import { createRepository } from '../src/data/repository.js';
import { createBackup, parseBackup } from '../src/data/backup.js';
import { memoryAdapter } from '../src/data/db.js';

const ISIN = 'IE00B4L5Y983';
const plan = { amountCents: 10_000, feesCents: 295, day: 31, next: '2026-01-31' };
async function setup() {
  const repo = createRepository(memoryAdapter());
  await repo.init();
  await repo.saveAccount({ name: 'Fineco', bank: 'Fineco', type: 'bank', color: '#2a78d6', icon: 'landmark' }, { valueCents: 100_000, date: '2026-01-01' });
  const id = await repo.addTrackedInvestment({ name: 'ETF', type: 'ETF', platform: 'Fineco' }, { isin: ISIN, symbol: 'SWDA.AS' },
    { quantity: 2_000_000, price: 900_000, feesCents: 0, date: '2025-12-01' });
  return { repo, id };
}

describe('PAC e piattaforma', () => {
  it('mantiene il giorno anche dopo i mesi corti', () => {
    expect(nextMonthly('2026-01-31', 31)).toBe('2026-02-28');
    expect(nextMonthly('2026-02-28', 31)).toBe('2026-03-31');
    expect(nextMonthly('2026-12-05', 5)).toBe('2027-01-05');
  });
  it('propone la prima chiusura dal giorno previsto', () => {
    expect(planProposal(plan, { '2026-01-30': 990_000, '2026-02-02': 1_000_000 })).toEqual({ price: 1_000_000, quantity: 1_000_000 });
    expect(planProposal(plan, {})).toEqual({ price: null, quantity: null });
    expect(validatePlan({ ...plan, amountCents: 0 }).amount).toBeTruthy();
  });
  it('registra o salta ogni rata una sola volta', async () => {
    const { repo, id } = await setup();
    const tracking = () => repo.state.investments[0].tracking;
    await repo.setPlan(id, plan);
    const lot = { quantity: 1_000_000, price: 1_000_000, feesCents: 295, date: '2026-02-02' };
    const both = await Promise.allSettled([repo.closePlanInstalment(id, plan.next, lot), repo.closePlanInstalment(id, plan.next, lot)]);
    expect(both.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
    expect([tracking().lots.length, tracking().plan.next]).toEqual([2, '2026-02-28']);
    await repo.closePlanInstalment(id, '2026-02-28', null);
    expect([tracking().lots.length, tracking().plan.next]).toEqual([2, '2026-03-31']);
    const restored = parseBackup(JSON.stringify(createBackup(repo.state)));
    expect(restored.data.investments[0].tracking.plan).toEqual(tracking().plan);
    await repo.setPlan(id, null);
    expect(tracking().plan).toBeUndefined();
  });
  it('rinominando il conto aggiorna gli investimenti collegati', async () => {
    const { repo } = await setup();
    await repo.saveAccount({ ...repo.state.accounts[0], name: 'Fineco Bank' });
    expect(repo.state.investments[0].platform).toBe('Fineco Bank');
  });
});
