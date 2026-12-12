/** Importazione da Fineco e Trade Republic. Tutti i dati sono inventati. */
import { describe, it, expect } from 'vitest';
import { readStatement } from '../src/importing/index.js';
import { readXlsxRows } from '../src/importing/xlsx.js';
import { decimalToScaled, isHolder, findIBAN } from '../src/importing/common.js';
import { buildPreview, buildImport, positions, incomplete, setItemType, guessAccount } from '../src/importing/plan.js';
import { createRepository } from '../src/data/repository.js';
import { createBackup, parseBackup } from '../src/data/backup.js';
import { memoryAdapter } from '../src/data/db.js';
import * as F from '../src/core/finance.js';

/* ---------- file di prova ---------- */

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes) => { let c = 0xffffffff; for (const b of bytes) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

async function deflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Archivio zip minimale: { nome: testo }. */
async function zip(files, { compress = true } = {}) {
  const enc = new TextEncoder();
  const parts = [];
  const central = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const raw = enc.encode(content);
    const data = compress ? await deflate(raw) : raw;
    const nameBytes = enc.encode(name);
    const header = new DataView(new ArrayBuffer(30));
    header.setUint32(0, 0x04034b50, true); header.setUint16(8, compress ? 8 : 0, true);
    header.setUint32(14, crc32(raw), true); header.setUint32(18, data.length, true); header.setUint32(22, raw.length, true);
    header.setUint16(26, nameBytes.length, true);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true); entry.setUint16(10, compress ? 8 : 0, true);
    entry.setUint32(16, crc32(raw), true); entry.setUint32(20, data.length, true); entry.setUint32(24, raw.length, true);
    entry.setUint16(28, nameBytes.length, true); entry.setUint32(42, offset, true);
    parts.push(new Uint8Array(header.buffer), nameBytes, data);
    central.push(new Uint8Array(entry.buffer), nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const size = central.reduce((a, b) => a + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, Object.keys(files).length, true); end.setUint16(10, Object.keys(files).length, true);
  end.setUint32(12, size, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)]).arrayBuffer();
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const col = (i) => String.fromCharCode(65 + i);
const serial = (iso) => Date.parse(iso) / 86_400_000 + 25569;

/** Foglio Excel con stringhe condivise, testi in linea, numeri e date come numero di serie. */
async function xlsx(rows, options) {
  const shared = [];
  const cells = rows.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => {
    const ref = `${col(c)}${r + 1}`;
    if (v === null) return '';
    if (typeof v === 'number') return `<c r="${ref}"><v>${v}</v></c>`;
    if (c === 5) return `<c r="${ref}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`;
    shared.push(v);
    return `<c r="${ref}" t="s"><v>${shared.length - 1}</v></c>`;
  }).join('')}</row>`).join('');
  return zip({
    'xl/workbook.xml': '<workbook><sheets><sheet name="Movimenti" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/sharedStrings.xml': `<sst>${shared.map((s) => `<si><t>${esc(s)}</t></si>`).join('')}</sst>`,
    'xl/worksheets/sheet1.xml': `<worksheet><sheetData>${cells}</sheetData></worksheet>`,
  }, options);
}

const HEADER = ['Data_Operazione', 'Data_Valuta', 'Entrate', 'Uscite', 'Descrizione', 'Descrizione_Completa', 'Stato', 'Moneymap'];
const finecoRows = () => [
  ['Conto Corrente: 0000001'],
  ['Intestazione Conto Corrente: ROSSI MARIO'],
  ['Saldo Finale: 1.234,56'],
  [],
  HEADER,
  [serial('2026-03-12'), serial('2026-03-10'), null, -12.5, 'Pagamento Visa Debit', 'SUPERMERCATO ESEMPIO CITTA IT Carta N. ***** 123 Data operazione 10/03/26', 'Contabilizzato', 'Alimentari'],
  [serial('2026-03-10'), serial('2026-03-10'), null, -300, 'Bonifico Istantaneo', 'Beneficiario: Mario Ros si IBAN: IT60 X0542811101000000123456 Data Inserimento: 10/03/2026', 'Contabilizzato', 'Altre spese'],
  [serial('2026-03-09'), serial('2026-03-09'), 50, null, 'Bonifico Istantaneo', 'Ordinante: GIULIA BIANCHI Beneficiar io: MARIO ROSSI Banca Ordinante: BANCA ESEMPIO Causale: regalo', 'Contabilizzato', 'Altre Entrate'],
  [serial('2026-03-05'), serial('2026-03-05'), null, -40.5, 'Compravendita Titoli', 'Compravendita Titoli ETF ESEMPIO ACC Qta/Val.nom. 1,500000', 'Contabilizzato', null],
  [serial('2026-02-27'), serial('2026-02-27'), 1500, null, 'Stipendio', 'Ord: AZIENDA ESEMPIO SPA Ben: ROSSI MARIO', 'Contabilizzato', 'Stipendio'],
  [serial('2026-03-13'), serial('2026-03-13'), null, -9.99, 'Pagamento Visa Debit', 'NEGOZIO IN ATTESA', 'Non contabilizzato', null],
];

const TR_HEADER = 'datetime,date,account_type,category,type,asset_class,name,symbol,shares,price,amount,fee,tax,currency,original_amount,original_currency,fx_rate,description,transaction_id,counterparty_name,counterparty_iban,payment_reference,mcc_code';
const trRow = (o) => TR_HEADER.split(',').map((k) => {
  const v = String(o[k] ?? '');
  return /[",]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}).join(',');
const BOND = 'IT0005273013';
const trText = () => [TR_HEADER,
  trRow({ date: '2026-03-11', category: 'CASH', type: 'TRANSFER_INBOUND', amount: '300.000000', currency: 'EUR', description: 'Incoming transfer from ROSSI MARIO (IT00A0301500000000000000001)', transaction_id: 'tx-1', counterparty_name: 'ROSSI MARIO', counterparty_iban: 'IT00A0301500000000000000001' }),
  trRow({ date: '2026-03-11', category: 'TRADING', type: 'BUY', asset_class: 'BOND', name: 'Mar. 2027', symbol: BOND, shares: '100.0000000000', price: '0.9900000000', amount: '-99.00', fee: '-1.00', tax: '0.05', currency: 'EUR', description: 'Buy trade IT0005273013 B.T.P. 2027   01.03, quantity: 100', transaction_id: 'tx-2' }),
  trRow({ date: '2026-09-01', category: 'CASH', type: 'INTEREST_PAYMENT', asset_class: 'BOND', name: 'Mar. 2027', symbol: BOND, amount: '1.500000', tax: '-0.19', currency: 'EUR', description: 'Interest Payment for ISIN IT0005273013', transaction_id: 'tx-3' }),
  trRow({ date: '2027-03-01', category: 'CORPORATE_ACTION', type: 'FINAL_MATURITY', asset_class: 'BOND', name: 'Mar. 2027', symbol: BOND, shares: '-100.0000000000', description: 'FINAL_MATURITY IT0005273013', transaction_id: 'tx-4' }),
  trRow({ date: '2027-03-02', category: 'CASH', type: 'FINAL_MATURITY', asset_class: 'BOND', name: 'Mar. 2027', symbol: BOND, amount: '100.000000', tax: '-0.12', currency: 'EUR', description: 'Final Maturity for ISIN IT0005273013', transaction_id: 'tx-5' }),
  trRow({ date: '2026-04-01', category: 'CASH', type: 'INTEREST_PAYMENT', amount: '2.000000', tax: '-0.52', currency: 'EUR', description: 'Interest payment for payout collection x', transaction_id: 'tx-6' }),
  trRow({ date: '2026-04-09', category: 'CASH', type: 'TAX_OPTIMIZATION', amount: '0.000000', tax: '-0.70', currency: 'EUR', description: 'Stamp Duty Tax (Cash)', transaction_id: 'tx-7' }),
  trRow({ date: '2026-04-10', category: 'CASH', type: 'TAX_OPTIMIZATION', amount: '0.000000', tax: '0', currency: 'EUR', description: 'Nothing', transaction_id: 'tx-8' }),
  trRow({ date: '2026-04-20', category: 'CASH', type: 'DIVIDEND', asset_class: 'STOCK', name: 'Azienda Esempio', symbol: 'US0000000002', shares: '1', amount: '0.500000', tax: '-0.08', currency: 'EUR', original_amount: '0.55', original_currency: 'USD', description: 'Cash Dividend', transaction_id: 'tx-9' }),
].join('\n');

const buffer = (text) => new TextEncoder().encode(text).buffer;

/** Sceglie l'altro conto dei trasferimenti rimasti senza, come farebbe l'utente. */
const complete = (items, state, accountId) => {
  items.filter((i) => i.outside).forEach((i) => { setItemType(i, 'transfer', state, accountId); i.otherAccountId = accountId; });
  return items;
};

async function setup() {
  const repo = createRepository(memoryAdapter());
  await repo.init();
  const fineco = await repo.saveAccount({ name: 'Conto Fineco', bank: 'Fineco', type: 'Conto corrente', color: '#257de0', icon: 'landmark' }, { valueCents: 100_000, date: '2026-03-01' });
  const tr = await repo.saveAccount({ name: 'Trade Republic', bank: 'Trade Republic', type: 'Liquidità presso broker', color: '#f47230', icon: 'wallet' }, { valueCents: 50_000, date: '2026-03-01' });
  return { repo, fineco, tr };
}

/* ---------- lettura ---------- */

describe('lettura dei file', () => {
  it('converte i decimali senza errori di virgola mobile', () => {
    expect(decimalToScaled('4769.800000', 2)).toBe(476980);
    expect(decimalToScaled('-0.005', 2)).toBe(-1);
    expect(decimalToScaled('1,000000', 6, { comma: true })).toBe(1_000_000);
    expect(decimalToScaled('0.1121835', 6)).toBe(112184);
    expect(decimalToScaled(-28.86, 2)).toBe(-2886);
    expect(decimalToScaled('abc', 2)).toBeNull();
  });
  it('riconosce l\'intestatario anche con nome e cognome invertiti o spezzati', () => {
    expect(isHolder('ROSSI MARIO', 'Mario Rossi')).toBe(true);
    expect(isHolder('Mario Ros si', 'Mario Rossi')).toBe(true);
    expect(isHolder('GIULIA ROSSI', 'Mario Rossi')).toBe(false);
    expect(isHolder('MARIO', 'Mario Rossi')).toBe(false);
    expect(findIBAN('IBAN: IT60 X0542811101000000123456 Data')).toBe('IT60X0542811101000000123456');
  });
  it('legge un .xlsx compresso e non compresso', async () => {
    for (const compress of [true, false]) {
      const rows = await readXlsxRows(await xlsx(finecoRows(), { compress }));
      expect(rows[4]).toEqual(HEADER);
      expect(rows[5][3]).toBe(-12.5);
    }
  });
  it('Fineco: classifica i movimenti e ignora quelli non contabilizzati', async () => {
    const s = await readStatement('movimenti.xlsx', await xlsx(finecoRows()));
    expect([s.bank, s.holder, s.finalBalance, s.skipped, s.rows.length]).toEqual(['Fineco', 'ROSSI MARIO', 123456, 1, 5]);
    const [card, transfer, gift, trade, salary] = s.rows;
    expect([card.suggested, card.category, card.amountCents, card.description, card.valueDate]).toEqual(['expense', 'exp-alimentari', -1250, 'SUPERMERCATO ESEMPIO CITTA IT', '2026-03-10']);
    expect([transfer.suggested, transfer.iban]).toEqual(['transfer', 'IT60X0542811101000000123456']);
    expect([gift.suggested, gift.category, gift.description]).toEqual(['income', 'inc-altro', 'Bonifico Istantaneo da GIULIA BIANCHI']);
    expect([trade.kind, trade.op.kind, trade.op.quantity, trade.op.name]).toEqual(['investment', 'buy', 1_500_000, 'ETF ESEMPIO ACC']);
    expect([salary.suggested, salary.category]).toEqual(['income', 'inc-stipendio']);
    expect(new Set(s.rows.map((r) => r.externalId)).size).toBe(5);
  });
  it('Trade Republic: titoli separati dalla liquidità, importi netti di commissioni e imposte', async () => {
    const s = await readStatement('export.csv', buffer(trText()), { holder: 'Mario Rossi' });
    expect([s.bank, s.rows.length, s.skipped]).toEqual(['Trade Republic', 8, 1]);
    const by = Object.fromEntries(s.rows.map((r) => [r.externalId, r]));
    expect([by['tr:tx-1'].suggested, by['tr:tx-1'].amountCents, by['tr:tx-1'].iban]).toEqual(['transfer', 30000, 'IT00A0301500000000000000001']);
    expect(by['tr:tx-2'].op).toMatchObject({ kind: 'buy', isin: BOND, assetClass: 'bond', quantity: 100_000_000, amountCents: -9900, feeCents: -100, taxCents: 5 });
    expect(by['tr:tx-2'].amountCents).toBe(-9995);
    expect(by['tr:tx-3'].op.kind).toBe('coupon');
    expect(by['tr:tx-4'].op).toMatchObject({ kind: 'maturity', quantity: -100_000_000, amountCents: 0 });
    expect([by['tr:tx-6'].suggested, by['tr:tx-6'].category, by['tr:tx-6'].amountCents]).toEqual(['income', 'inc-interessi', 148]);
    expect([by['tr:tx-7'].suggested, by['tr:tx-7'].category, by['tr:tx-7'].description]).toEqual(['expense', 'exp-imposte', 'Imposta di bollo']);
    expect(by['tr:tx-9'].op.kind).toBe('dividend');
    expect(by['tr:tx-9'].notes).toContain('0.55 USD');
  });
  it('Fineco: canone e sconto dello stesso mese si annullano; i tributi non sono commissioni', async () => {
    const rows = finecoRows();
    rows.push(
      [serial('2026-02-05'), serial('2026-01-31'), null, -6.95, 'Canone Mensile Conto', 'Canone Mensile Conto Gennaio 2026', 'Contabilizzato', 'Altre spese'],
      [serial('2026-02-05'), serial('2026-01-31'), 6.95, null, 'Sconto Canone Mensile', 'Sconto Canone Mensile Gennaio 2026', 'Contabilizzato', 'Rimborsi'],
      [serial('2026-03-05'), serial('2026-02-28'), null, -6.95, 'Canone Mensile Conto', 'Canone Mensile Conto Febbraio 2026', 'Contabilizzato', 'Altre spese'],
      [serial('2026-01-20'), serial('2026-01-19'), null, -30, 'Pagamento Visa Debit', 'PAGAMENTO ENTE ESEMPIO IT Carta N. ***** 123', 'Contabilizzato', 'Tasse e tributi'],
    );
    const s = await readStatement('movimenti.xlsx', await xlsx(rows));
    expect(s.netted).toBe(1);
    expect(s.rows.filter((r) => /canone/i.test(r.description)).map((r) => r.notes)).toEqual(['Canone Mensile Conto Febbraio 2026']);
    expect(s.rows.at(-1).category).toBe('exp-tasse');
  });
  it('senza il nome dell\'intestatario i bonifici restano entrate da controllare', async () => {
    const s = await readStatement('export.csv', buffer(trText()));
    expect([s.rows[0].suggested, s.rows[0].review]).toEqual(['income', true]);
  });
  it('rifiuta file non riconosciuti o rovinati', async () => {
    await expect(readStatement('a.csv', buffer('a,b\n1,2'))).rejects.toThrow(/Formato non riconosciuto/);
    await expect(readStatement('a.xlsx', buffer('non è uno zip'))).rejects.toThrow(/Excel/);
    await expect(readStatement('a.csv', buffer(trText().replace('300.000000', '3x')))).rejects.toThrow(/Riga 2/);
  });
});

/* ---------- anteprima e salvataggio ---------- */

describe('importazione', () => {
  it('non tocca i saldi, separa titoli e trasferimenti e non reimporta lo stesso file', async () => {
    const { repo, fineco, tr } = await setup();
    const snapshots = structuredClone(repo.state.snapshots);
    const s = await readStatement('movimenti.xlsx', await xlsx(finecoRows()));
    const items = buildPreview(s, repo.state, fineco);
    const transfer = items.find((i) => i.outside);
    // IBAN mai visto: nessuna domanda, resta un trasferimento verso "Altri conti a mio nome"
    expect([transfer.type, transfer.otherAccountId, incomplete(items).length]).toEqual(['transfer', '@altri-conti', 0]);
    transfer.otherAccountId = tr; // l'utente può scegliere il conto vero
    await repo.importStatement({ source: 'fineco', accountId: fineco, fileName: 'movimenti.xlsx', holderName: s.holder, ...buildImport(items, fineco) });

    expect(repo.state.snapshots).toEqual(snapshots);
    expect(repo.state.transactions).toHaveLength(4);
    expect(repo.state.investmentOps).toHaveLength(1);
    const saved = repo.state.transactions.find((t) => t.type === 'transfer');
    expect([saved.accountId, saved.toAccountId, saved.amountCents]).toEqual([fineco, tr, 30000]);
    expect(F.totals(repo.state.transactions)).toMatchObject({ income: 155000, expense: 1250 });
    expect(repo.state.settings.holderName).toBe('ROSSI MARIO');
    expect(repo.state.settings.ibanAccounts).toEqual({ IT60X0542811101000000123456: tr });

    const again = buildPreview(s, repo.state, fineco);
    expect(again.every((i) => i.status === 'imported')).toBe(true);
    expect(guessAccount(transfer.row, repo.state, fineco)).toBe(tr); // IBAN imparato
    expect(buildImport(again, fineco)).toMatchObject({ transactions: [], operations: [] });
  });

  it('segnala i movimenti inseriti a mano e lascia scegliere', async () => {
    const { repo, fineco, tr } = await setup();
    const exp = repo.state.categories.find((c) => c.id === 'exp-alimentari').id;
    const manual = await repo.saveTransaction({ type: 'expense', amountCents: 1250, description: 'Spesa', categoryId: exp, accountId: fineco, date: '2026-03-10', notes: '' });
    const s = await readStatement('movimenti.xlsx', await xlsx(finecoRows()));
    const items = complete(buildPreview(s, repo.state, fineco), repo.state, tr);
    const dup = items.find((i) => i.status === 'duplicate');
    expect([dup.match.id, dup.action, items.filter((i) => i.status === 'duplicate').length]).toEqual([manual, 'keep', 1]);

    dup.action = 'replace';
    const result = await repo.importStatement({ source: 'fineco', accountId: fineco, ...buildImport(items, fineco) });
    expect(result).toMatchObject({ transactions: 4, replaced: 1 });
    expect(repo.state.transactions.some((t) => t.id === manual)).toBe(false);

    const undo = await repo.undoImport(result.batchId);
    expect(undo).toEqual({ restored: 1, lost: 0 });
    expect(repo.state.transactions.map((t) => t.id)).toEqual([manual]);
    expect([repo.state.investmentOps.length, repo.state.imports.length]).toEqual([0, 0]);
  });

  it('riconosce lo stesso bonifico visto dai due conti', async () => {
    const { repo, fineco, tr } = await setup();
    const f = await readStatement('movimenti.xlsx', await xlsx(finecoRows()));
    const first = complete(buildPreview(f, repo.state, fineco), repo.state, tr);
    await repo.importStatement({ source: 'fineco', accountId: fineco, holderName: f.holder, ...buildImport(first, fineco) });
    const t = await readStatement('export.csv', buffer(trText()), { holder: repo.state.settings.holderName });
    const items = buildPreview(t, repo.state, tr);
    const incoming = items.find((i) => i.row.externalId === 'tr:tx-1');
    expect([incoming.status, incoming.action, incoming.otherAccountId]).toEqual(['duplicate', 'keep', fineco]);
    await repo.importStatement({ source: 'trade-republic', accountId: tr, ...buildImport(items, tr) });
    expect(repo.state.transactions.filter((x) => x.type === 'transfer')).toHaveLength(1);
    expect(repo.state.categories.some((c) => c.id === 'exp-imposte')).toBe(true);
  });

  it('il bonifico già importato dall\'altro conto insegna il conto anche alle altre righe con lo stesso IBAN', async () => {
    const { repo, fineco, tr } = await setup();
    const t = await readStatement('export.csv', buffer(trText()), { holder: 'Mario Rossi' });
    await repo.importStatement({ source: 'trade-republic', accountId: tr, ...buildImport(buildPreview(t, repo.state, tr), tr) });
    const rows = finecoRows();
    rows.push([serial('2026-03-08'), serial('2026-03-08'), null, -200, 'Bonifico Istantaneo', 'Beneficiario: Mario Rossi IBAN: IT60X0542811101000000123456', 'Contabilizzato', null]);
    const items = buildPreview(await readStatement('movimenti.xlsx', await xlsx(rows)), repo.state, fineco);
    const [same, other] = items.filter((i) => i.row.iban);
    expect([same.status, same.otherAccountId, other.status, other.type, other.otherAccountId, Boolean(other.outside)])
      .toEqual(['duplicate', tr, 'new', 'transfer', tr, false]);
    expect(incomplete(items)).toHaveLength(0);
  });

  it('un bonifico tra conti propri verso un conto non presente resta un trasferimento, non un\'entrata', async () => {
    const repo = createRepository(memoryAdapter());
    await repo.init();
    const only = await repo.saveAccount({ name: 'TR', bank: 'Trade Republic', type: 'Altro', color: '#257de0', icon: 'wallet' }, { valueCents: 0, date: '2026-01-01' });
    const s = await readStatement('export.csv', buffer(trText()), { holder: 'Mario Rossi' });
    const items = buildPreview(s, repo.state, only);
    expect([items[0].type, items[0].otherAccountId, items[0].outside, incomplete(items).length]).toEqual(['transfer', '@altri-conti', true, 0]);
    items[0].otherAccountId = ''; // scelta manuale lasciata vuota: va completata
    expect(incomplete(items)).toHaveLength(1);
    await expect(repo.importStatement({ source: 'trade-republic', accountId: only, ...buildImport(items, only) }))
      .rejects.toThrow(/conto di destinazione|Scegli|conto/);
    expect(repo.state.transactions).toHaveLength(0);
    expect(repo.state.accounts).toHaveLength(1);

    const result = await repo.importStatement({ source: 'trade-republic', accountId: only, ...buildImport(buildPreview(s, repo.state, only), only) });
    expect(result.createdAccounts).toBe(1);
    const other = repo.state.accounts.find((a) => a.name === 'Altri conti a mio nome');
    const t = repo.state.transactions.find((x) => x.amountCents === 30000);
    expect([t.type, t.accountId, t.toAccountId, t.categoryId]).toEqual(['transfer', other.id, only, '']);
    expect(F.totals(repo.state.transactions).income).toBe(F.totals(repo.state.transactions.filter((x) => x !== t)).income);
    expect(repo.state.snapshots.filter((x) => x.entityId === other.id).map((x) => x.valueCents)).toEqual([0]);
    expect(repo.state.settings.ibanAccounts).toEqual({}); // l'IBAN non viene legato al conto automatico
    expect(parseBackup(JSON.stringify(createBackup(repo.state))).data.imports[0].createdAccounts).toEqual([other.id]);

    // annullando l'importazione sparisce anche il conto creato (saldo mai cambiato)
    const [first] = repo.state.imports;
    await repo.undoImport(first.id);
    expect(repo.state.accounts.map((a) => a.name)).toEqual(['TR']);
    expect(repo.state.snapshots.some((x) => x.entityId === other.id)).toBe(false);
  });

  it('i prelievi di contanti diventano trasferimenti verso un conto Contanti creato se manca', async () => {
    const { repo, fineco } = await setup();
    const rows = finecoRows();
    rows.push([serial('2026-03-09'), serial('2026-03-09'), null, -5000, 'Prelievo Bancomat', 'Prelievo contanti ATM', 'Contabilizzato', null]);
    const s = await readStatement('movimenti.xlsx', await xlsx(rows));
    const items = buildPreview(s, repo.state, fineco);
    const cash = items.find((i) => i.row.cashDesk);
    expect([cash.type, cash.otherAccountId]).toEqual(['transfer', '@contanti']);
  });

  it('riassume le posizioni: il BTP scaduto risulta chiuso con il suo risultato', async () => {
    const { repo, tr } = await setup();
    const s = await readStatement('export.csv', buffer(trText()), { holder: 'Mario Rossi' });
    await repo.importStatement({ source: 'trade-republic', accountId: tr, ...buildImport(buildPreview(s, repo.state, tr), tr) });
    const [stock, bond] = [...positions(repo.state.investmentOps)].sort((a, b) => a.name.localeCompare(b.name));
    expect(bond).toMatchObject({ isin: BOND, status: 'closed', quantity: 0, paidCents: 9995, receivedCents: 9988, incomeCents: 131, resultCents: 124 });
    expect(bond.name).toContain('B.T.P.');
    expect(stock).toMatchObject({ status: 'partial', incomeCents: 42 });
  });

  it('backup: nuove sezioni salvate e controllate, backup vecchi ancora validi', async () => {
    const { repo, fineco, tr } = await setup();
    const s = await readStatement('movimenti.xlsx', await xlsx(finecoRows()));
    await repo.importStatement({ source: 'fineco', accountId: fineco, holderName: s.holder, ...buildImport(complete(buildPreview(s, repo.state, fineco), repo.state, tr), fineco) });
    const backup = createBackup(repo.state);
    const parsed = parseBackup(JSON.stringify(backup));
    expect(parsed.ok).toBe(true);
    expect(parsed.data.investmentOps).toEqual(repo.state.investmentOps);
    expect(parsed.data.transactions.every((t) => t.importId)).toBe(true);
    expect(parsed.data.settings.holderName).toBe('ROSSI MARIO');

    const old = structuredClone(backup);
    old.schemaVersion = 2;
    delete old.data.investmentOps; delete old.data.imports;
    old.data.transactions.forEach((t) => { delete t.importId; delete t.importBatch; });
    const legacy = parseBackup(JSON.stringify(old));
    expect([legacy.ok, legacy.data.investmentOps, legacy.data.imports]).toEqual([true, [], []]);

    const bad = structuredClone(backup);
    bad.data.investmentOps[0].kind = 'furto';
    expect(parseBackup(JSON.stringify(bad)).ok).toBe(false);
    const orphan = structuredClone(backup);
    orphan.data.investmentOps[0].accountId = 'inesistente';
    expect(parseBackup(JSON.stringify(orphan)).ok).toBe(false);

    const fresh = createRepository(memoryAdapter());
    await fresh.init();
    await fresh.replaceAll(parsed.data);
    expect(fresh.state.investmentOps).toHaveLength(1);
    expect(fresh.state.imports).toHaveLength(1);
  });

  it('un conto con operazioni su titoli viene archiviato, non perso', async () => {
    const { repo, tr } = await setup();
    const s = await readStatement('export.csv', buffer(trText()));
    const items = buildPreview(s, repo.state, tr).filter((i) => i.row.kind === 'investment');
    await repo.importStatement({ source: 'trade-republic', accountId: tr, ...buildImport(items, tr) });
    await repo.deleteAccount(tr);
    expect(repo.state.accounts.find((a) => a.id === tr).archived).toBe(true);
    expect(repo.state.investmentOps.length).toBeGreaterThan(0);
    await repo.deleteAccount(tr, { withTransactions: true });
    expect([repo.state.accounts.some((a) => a.id === tr), repo.state.investmentOps.length, repo.state.imports.length]).toEqual([false, 0, 0]);
  });
});
