import { describe, it, expect } from 'vitest';
import * as I from '../src/core/insights.js';
import { createRepository } from '../src/data/repository.js';
import { memoryAdapter } from '../src/data/db.js';
import { createBackup, parseBackup } from '../src/data/backup.js';
import { buildPreview } from '../src/importing/plan.js';

// solo dati inventati
let n = 0;
const tx = (date, amountCents, description, categoryId = 'exp-altro', type = 'expense') =>
  ({ id: `t${n++}`, type, amountCents, description, notes: '', categoryId, accountId: 'a', toAccountId: '', date, createdAt: date });

describe('beneficiari', () => {
  it('toglie parole della banca, numeri e date', () => {
    expect(I.merchantKey('Pagamento Visa Debit STREAMFLIX.COM 12/03')).toBe('streamflix');
    expect(I.merchantKey('STREAMFLIX.COM AMSTERDAM')).toBe('streamflix amsterdam');
    expect(I.merchantKey('SUPERMERCATO ESEMPIO CITTA IT')).toBe('supermercato esempio');
    expect(I.merchantKey('Supermercato Esempio 0042')).toBe('supermercato esempio');
  });
  it('classifica i beneficiari per totale', () => {
    const list = [tx('2026-03-01', 3000, 'SUPERMERCATO ESEMPIO CITTA IT'), tx('2026-03-08', 2000, 'Supermercato Esempio 0042'),
      tx('2026-03-09', 4000, 'Benzina Rossi'), tx('2026-03-10', 9999, 'Stipendio', 'inc-stipendio', 'income')];
    const top = I.topMerchants(list);
    expect(top.map((m) => [m.key, m.total, m.count])).toEqual([['supermercato esempio', 5000, 2], ['benzina rossi', 4000, 1]]);
    expect(top[0].average).toBe(2500);
    expect(Math.round(top[0].share)).toBe(56);
  });
});

describe('spese ricorrenti', () => {
  const months = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
  const sub = months.map((m) => tx(`${m}-05`, 1299, 'STREAMFLIX.COM', 'exp-abbonamenti'));
  const bills = months.map((m, i) => tx(`${m}-${i % 2 ? '20' : '18'}`, [6000, 7200, 5100, 6600, 8000, 6400][i], 'Addebito SDD Luce Esempio', 'exp-casa'));
  const insurance = [tx('2024-12-01', 40000, 'Assicurazione Auto'), tx('2025-12-02', 42000, 'Assicurazione Auto')];
  const shop = ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'].map((d) => tx(d, 5000, 'Supermercato Esempio'));
  const gone = ['2026-01-10', '2026-02-10', '2026-03-10'].map((d) => tx(d, 999, 'Palestra Esempio'));
  const all = [...sub, ...bills, ...insurance, ...shop, ...gone];
  const found = I.detectRecurring(all, '2026-12-12');
  const by = Object.fromEntries(found.map((r) => [r.key, r]));

  it('riconosce mensili e annuali, non la spesa settimanale', () => {
    expect(by.streamflix).toMatchObject({ frequency: 'monthly', amountCents: 1299, annualCents: 15588, next: '2026-12-05', active: true, variable: false });
    expect(by['luce esempio']).toMatchObject({ frequency: 'monthly', active: true, variable: true });
    expect(by['assicurazione auto']).toMatchObject({ frequency: 'annual', amountCents: 41000, monthlyCents: 3417, next: '2026-12-02', active: true });
    expect(by['supermercato esempio']).toBeUndefined();
  });
  it('segna come non più attive quelle che non arrivano più', () => {
    expect(by['palestra esempio'].active).toBe(false);
  });
  it('scarta importi troppo diversi', () => {
    const odd = ['2026-08-01', '2026-09-01', '2026-10-01'].map((d, i) => tx(d, [1000, 5000, 1000][i], 'Negozio Strano'));
    expect(I.detectRecurring(odd, '2026-10-15')).toEqual([]);
  });
});

describe('tasso di risparmio e medie', () => {
  it('calcola la quota non spesa', () => {
    expect(I.savingsRate(200000, 150000)).toBe(25);
    expect(I.savingsRate(100000, 120000)).toBe(-20);
    expect(I.savingsRate(0, 5000)).toBeNull();
  });
  it('media dei mesi precedenti, solo da quando ci sono dati, con zeri', () => {
    const list = [tx('2026-09-10', 30000, 'Spesa', 'exp-alimentari'), tx('2026-10-10', 60000, 'Spesa', 'exp-alimentari'),
      tx('2026-10-11', 9000, 'Cinema', 'exp-svago'), tx('2026-12-01', 1000, 'Spesa', 'exp-alimentari')];
    const avg = I.categoryAverages(list, '2026-12');
    expect(avg.months).toBe(3); // settembre, ottobre, novembre (vuoto)
    expect(avg.byCategory.get('exp-alimentari')).toBe(30000);
    expect(avg.byCategory.get('exp-svago')).toBe(3000);
    expect(I.categoryAverages(list, '2026-09').months).toBe(0);
  });
});

describe('previsione e budget', () => {
  const history = ['2026-09', '2026-10', '2026-11'].flatMap((m) => [
    tx(`${m}-05`, 1000, 'STREAMFLIX.COM', 'exp-abbonamenti'),
    tx(`${m}-08`, 10000, 'Supermercato Esempio', 'exp-alimentari'),
    tx(`${m}-22`, 20000, 'Supermercato Esempio', 'exp-alimentari'),
  ]);
  const december = [tx('2026-12-05', 1000, 'Pagamento STREAMFLIX.COM', 'exp-abbonamenti'), tx('2026-12-10', 20000, 'Supermercato Esempio', 'exp-alimentari')];

  it('mese passato: uscite effettive', () => {
    const f = I.monthForecast(history, '2026-10', '2026-12-15');
    expect(f).toMatchObject({ complete: true, spent: 31000, projected: 31000 });
    expect(I.detectRecurring(history, '2026-12-15').map((r) => r.key)).toEqual(['streamflix']);
  });
  it('mese in corso: speso + ricorrenti in arrivo + variabili proiettate', () => {
    const f = I.monthForecast([...history, ...december.slice(1)], '2026-12', '2026-12-15');
    expect(f.upcoming).toBe(1000); // lo streaming non è ancora arrivato (atteso il 05, entro 10 giorni)
    const food = f.byCategory.get('exp-alimentari');
    // metà mese: metà ritmo (20000/15*31 = 41333) e metà media (30000)
    expect(food.projected).toBe(Math.round((15 / 31) * (20000 / 15) * 31 + (16 / 31) * 30000));
    expect(f.byCategory.get('exp-abbonamenti').projected).toBe(1000);
    expect(I.monthForecast(history, '2027-01', '2026-12-15')).toBeNull();
  });
  it('una ricorrente già pagata non viene contata due volte', () => {
    const f = I.monthForecast([...history, ...december], '2026-12', '2026-12-15');
    expect(f.upcoming).toBe(0);
    expect(f.byCategory.get('exp-abbonamenti').projected).toBe(1000);
  });
  it('livelli del budget', () => {
    const f = I.monthForecast([...history, ...december], '2026-12', '2026-12-15');
    const rows = I.budgetStatus({ 'exp-alimentari': 25000, 'exp-abbonamenti': 900, 'exp-svago': 10000, 'exp-casa': 0 }, f);
    const by = Object.fromEntries(rows.map((r) => [r.categoryId, r]));
    expect(by['exp-abbonamenti']).toMatchObject({ level: 'over', remaining: -100 });
    expect(by['exp-alimentari']).toMatchObject({ level: 'risk', spent: 20000, remaining: 5000 });
    expect(by['exp-svago']).toMatchObject({ level: 'ok', spent: 0 });
    expect(by['exp-casa']).toBeUndefined();
    expect(rows[0].categoryId).toBe('exp-abbonamenti');
  });
});

describe('regole di categorizzazione', () => {
  const categories = [{ id: 'exp-alimentari', type: 'expense' }, { id: 'exp-svago', type: 'expense' }, { id: 'inc-extra', type: 'income' }];
  const rules = [{ id: 'r1', text: 'esempio', categoryId: 'exp-alimentari' }, { id: 'r2', text: 'Rossi', categoryId: 'inc-extra' }];
  it('vale la prima regola del tipo giusto, senza badare alle maiuscole', () => {
    expect(I.ruleCategory(rules, { description: 'SUPERMERCATO ESEMPIO' }, 'expense', categories)).toBe('exp-alimentari');
    expect(I.ruleCategory(rules, { description: 'Bonifico', notes: 'da ROSSI' }, 'income', categories)).toBe('inc-extra');
    expect(I.ruleCategory(rules, { description: 'Pagamento Rossi' }, 'expense', categories)).toBeNull();
    expect(I.ruleCategory(rules, { description: 'esempio' }, 'transfer', categories)).toBeNull();
  });

  it('salva, applica ai movimenti, segue l\'eliminazione della categoria e finisce nel backup', async () => {
    const repo = createRepository(memoryAdapter());
    await repo.init();
    const accountId = await repo.saveAccount({ name: 'Conto', bank: 'Banca Esempio', type: 'Conto corrente', color: '#257de0', icon: 'landmark', description: '' }, { valueCents: 0, date: '2026-12-01' });
    const save = (description) => repo.saveTransaction({ type: 'expense', amountCents: 1000, description, categoryId: 'exp-altro', accountId, date: '2026-12-02', notes: '' });
    await save('SUPERMERCATO ESEMPIO');
    await save('Cinema');
    await expect(repo.saveRule({ text: ' e ', categoryId: 'exp-alimentari' })).rejects.toThrow();
    const id = await repo.saveRule({ text: '  supermercato   esempio ', categoryId: 'exp-alimentari' });
    expect(repo.state.settings.rules).toEqual([{ id, text: 'supermercato esempio', categoryId: 'exp-alimentari' }]);
    await expect(repo.saveRule({ text: 'SUPERMERCATO ESEMPIO', categoryId: 'exp-svago' })).rejects.toThrow();
    expect(await repo.applyRules()).toBe(1);
    expect(repo.state.transactions.map((t) => t.categoryId).sort()).toEqual(['exp-alimentari', 'exp-altro']);
    expect(await repo.applyRules()).toBe(0);

    await repo.setBudget('exp-alimentari', 30000);
    await repo.setBudget('exp-svago', 5000);
    await expect(repo.setBudget('inc-extra', 100)).rejects.toThrow();
    await repo.setBudget('exp-svago', 0);
    expect(repo.state.settings.budgets).toEqual({ 'exp-alimentari': 30000 });

    const backup = parseBackup(JSON.stringify(createBackup(repo.state, '2026-12-12T00:00:00Z')));
    expect(backup.ok).toBe(true);
    expect(backup.data.settings.rules).toEqual(repo.state.settings.rules);
    expect(backup.data.settings.budgets).toEqual({ 'exp-alimentari': 30000 });

    await repo.restoreDefaults();
    expect(repo.state.settings.rules).toHaveLength(1);

    await repo.deleteCategory('exp-alimentari', 'exp-altro');
    expect(repo.state.settings.rules[0].categoryId).toBe('exp-altro');
    expect(repo.state.settings.budgets).toEqual({ 'exp-altro': 30000 });
  });

  it('le regole decidono la categoria nell\'anteprima di importazione', () => {
    const state = {
      accounts: [{ id: 'a', name: 'Conto', archived: false }], transactions: [], investmentOps: [],
      categories: [{ id: 'exp-alimentari', name: 'Alimentari', type: 'expense' }, { id: 'exp-svago', name: 'Svago', type: 'expense' }, { id: 'exp-altro', name: 'Altre spese', type: 'expense' }],
      settings: { ibanAccounts: {}, rules: [{ id: 'r', text: 'cinema', categoryId: 'exp-svago' }] },
    };
    const row = (description) => ({ kind: 'cash', externalId: description, date: '2026-12-01', amountCents: -1000, description, notes: '', suggested: 'expense', category: 'exp-alimentari' });
    const items = buildPreview({ rows: [row('Cinema Esempio'), row('Supermercato')] }, state, 'a');
    expect(items.map((i) => i.categoryId)).toEqual(['exp-svago', 'exp-alimentari']);
  });
});

describe('backup precedenti alla 1.5.0', () => {
  it('senza budget e regole restano vuoti', async () => {
    const repo = createRepository(memoryAdapter());
    await repo.init();
    const raw = createBackup(repo.state, '2026-12-12T00:00:00Z');
    delete raw.data.settings.budgets;
    delete raw.data.settings.rules;
    const parsed = parseBackup(JSON.stringify(raw));
    expect(parsed.data.settings.budgets).toEqual({});
    expect(parsed.data.settings.rules).toEqual([]);
  });
});
