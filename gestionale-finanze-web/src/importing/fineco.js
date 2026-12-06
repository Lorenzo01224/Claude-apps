/** Lista movimenti di Fineco esportata in Excel (.xlsx). */
import { excelDate } from './xlsx.js';
import { ImportError, cents, decimalToScaled, fingerprint, tidy, loose, findIBAN, isHolder, uniqueIds } from './common.js';

export const REQUIRED = ['Data_Operazione', 'Data_Valuta', 'Entrate', 'Uscite', 'Descrizione', 'Descrizione_Completa', 'Stato'];

/** Categoria della banca (colonna Moneymap) -> categoria predefinita del programma. */
const MONEYMAP = {
  'internet telefono e tecnologia': 'exp-tecnologia',
  'giochi cultura e spettacoli': 'exp-svago',
  'hotel ristoranti e viaggi': 'exp-ristoranti',
  trasporti: 'exp-trasporti',
  'salute e bellezza': 'exp-salute',
  'tasse e tributi': 'exp-tasse', // pagamenti alla pubblica amministrazione, non costi della banca
};
const MONEYMAP_WORDS = [['aliment', 'exp-alimentari'], ['supermercat', 'exp-alimentari'], ['casa', 'exp-casa'], ['abbonament', 'exp-abbonamenti']];
const INCOME_MONEYMAP = { stipendio: 'inc-stipendio', rimborsi: 'inc-rimborsi', 'regali e donazioni': 'inc-regali' };

const spendingCategory = (moneymap) => {
  const key = moneymap.toLowerCase().trim();
  return MONEYMAP[key] ?? MONEYMAP_WORDS.find(([w]) => key.includes(w))?.[1] ?? 'exp-altro';
};

export function findHeader(rows) {
  return rows.slice(0, 60).findIndex((row) => REQUIRED.every((name) => row.some((c) => String(c ?? '').trim() === name)));
}

function toISO(value) {
  if (typeof value === 'number') return excelDate(value);
  const m = String(value ?? '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return /^\d{4}-\d{2}-\d{2}/.test(String(value ?? '')) ? String(value).slice(0, 10) : null;
}

const between = (text, starts, ends) => {
  const re = new RegExp(`(?:${starts.join('|')})\\s?:\\s*(.*?)\\s*(?:${ends.join('|')}|$)`, 'i');
  return tidy(text.match(re)?.[1] ?? '');
};
const payer = (text) => between(text, [loose('Ordinante'), `\\b${loose('Ord')}`], [loose('Beneficiario'), `\\b${loose('Ben')}\\s?:`, `\\b${loose('Banca')}`, loose('Dt-ord')]);
const payee = (text) => between(text, [loose('Beneficiario'), `\\b${loose('Ben')}`], [`\\b${loose('IBAN')}`, `\\b${loose('Ins')}\\s?:`, loose('Data'), loose('Dt-ord'), `\\b${loose('Da')}\\s?:`]);
const merchant = (text) => tidy(text.replace(/^.*?presso:\s*/i, '').replace(/\s*Carta\s?N[\s\S]*$/i, ''));

/** Classifica una riga: movimento di denaro o operazione su titoli. */
function classify(op, full, amount, moneymap, holder) {
  const o = op.toLowerCase();
  const sign = amount >= 0 ? 1 : -1;
  const cash = (suggested, category, extra = {}) => ({ kind: 'cash', suggested, category, ...extra });
  const byIncome = (category) => (sign > 0 ? cash('income', category) : cash('expense', 'exp-altro'));

  if (o.includes('compravendita titoli') || o.includes('rimborso titoli')) {
    const m = full.match(/Titoli\s+(.*?)\s+Qta\/Val\.\s?nom\.\s*([\d.,]+)/i);
    const quantity = Math.abs(decimalToScaled(m?.[2] ?? '0', 6, { comma: true }) ?? 0);
    const kind = o.includes('rimborso') ? 'maturity' : sign < 0 ? 'buy' : 'sell';
    return { kind: 'investment', op: { kind, isin: '', name: tidy(m?.[1]) || op, assetClass: '', quantity: kind === 'buy' ? quantity : -quantity } };
  }
  if (o.includes('dividend')) return { kind: 'investment', op: { kind: 'dividend', isin: '', name: tidy(full) || op, assetClass: '', quantity: 0 } };
  if (o.includes('cedol')) return { kind: 'investment', op: { kind: 'coupon', isin: '', name: tidy(full) || op, assetClass: '', quantity: 0 } };
  if (o.includes('stipendio')) return byIncome('inc-stipendio');
  if (o.startsWith('sconto canone')) return byIncome('inc-rimborsi');
  if (/^(imposta|riten|canone|recupero spese|commission|spese)/.test(o)) {
    return sign < 0 ? cash('expense', 'exp-imposte') : cash('income', 'inc-rimborsi');
  }
  if (o.startsWith('accr.su carta') || o.startsWith('storno')) return byIncome('inc-rimborsi');
  if (o.startsWith('pagamento') || o.startsWith('sepa direct debit') || o.startsWith('addebito')) {
    return sign < 0 ? cash('expense', spendingCategory(moneymap)) : cash('income', 'inc-rimborsi');
  }
  if (o.startsWith('prelievo') || o.startsWith('versamento contanti')) return cash('transfer', '', { cashDesk: true, review: true });
  if (o.includes('interess')) return sign > 0 ? cash('income', 'inc-interessi') : cash('expense', 'exp-imposte');
  if (o.includes('bonifico') || o.includes('giroconto') || o.includes('girofondi')) {
    const counterparty = sign > 0 ? payer(full) : payee(full);
    const iban = sign < 0 ? findIBAN(full.match(new RegExp(`${loose('IBAN')}\\s?:?([\\s\\S]{15,45})`, 'i'))?.[1]) : '';
    if (holder && isHolder(counterparty, holder)) return cash('transfer', '', { counterparty, iban });
    const category = sign > 0 ? INCOME_MONEYMAP[moneymap.toLowerCase().trim()] ?? 'inc-altro' : spendingCategory(moneymap);
    return cash(sign > 0 ? 'income' : 'expense', category, { counterparty, iban });
  }
  // operazione sconosciuta: decide il segno, ma va controllata
  return { ...byIncome('inc-altro'), review: true };
}

function describe(op, full, info) {
  const o = op.toLowerCase();
  if (o.startsWith('pagamento visa') || o.startsWith('pagamento bancomat') || o.startsWith('pagamento mastercard')) {
    return merchant(full) || op;
  }
  if (o.startsWith('accr.su carta')) return `Rimborso su carta · ${merchant(full)}`;
  if (info.counterparty) return `${op} ${info.amount > 0 ? 'da' : 'a'} ${info.counterparty}`;
  if (info.kind === 'investment') return `${op} · ${info.op.name}`;
  return op;
}

export function parseFineco(rows, options = {}) {
  const header = findHeader(rows);
  if (header < 0) throw new ImportError('Non trovo le intestazioni della lista movimenti Fineco.');
  const names = rows[header].map((c) => String(c ?? '').trim());
  const preamble = rows.slice(0, header).flat().map((c) => String(c ?? ''));
  const holder = tidy(preamble.find((c) => /^Intestazione/i.test(c))?.replace(/^[^:]*:/, '') ?? '') || tidy(options.holder);
  const finalText = preamble.find((c) => /^Saldo finale/i.test(c))?.replace(/^[^:]*:/, '').trim();
  const finalBalance = finalText ? cents(finalText, { comma: true }) : null;

  const parsed = [];
  let skipped = 0;
  rows.slice(header + 1).forEach((values, i) => {
    const line = header + i + 2;
    if (!values.some((v) => v !== null && v !== '')) return;
    const r = Object.fromEntries(names.map((name, j) => [name, values[j] ?? null]));
    const date = toISO(r.Data_Operazione);
    if (String(r.Stato ?? '').trim().toLowerCase() !== 'contabilizzato' || !date) { skipped++; return; }
    const income = r.Entrate ?? '';
    const raw = income !== '' && income !== null ? income : r.Uscite;
    let amount = cents(raw ?? '', { comma: typeof raw === 'string' && raw.includes(',') });
    if (amount === null || amount === 0) throw new ImportError(`Riga ${line}: importo mancante o non leggibile.`);
    if (raw === r.Uscite && amount > 0) amount = -amount; // alcune esportazioni hanno le uscite senza segno
    const op = tidy(r.Descrizione);
    const full = tidy(r.Descrizione_Completa);
    const moneymap = tidy(r.Moneymap);
    const info = { ...classify(op, full, amount, moneymap, holder), amount };
    const valueDate = toISO(r.Data_Valuta) ?? date;
    parsed.push({
      line, date, valueDate, amountCents: amount,
      description: describe(op, full, info).slice(0, 200),
      notes: full === op ? '' : full.slice(0, 2000),
      externalId: `fineco:${fingerprint([date, valueDate, amount, op, full].join('|'))}`,
      ...info,
      ...(info.kind === 'investment' ? { op: { ...info.op, amountCents: amount, feeCents: 0, taxCents: 0 } } : {}),
    });
  });
  const { rows: kept, netted } = netFees(parsed);
  return { bank: 'Fineco', source: 'fineco', holder, finalBalance, skipped, netted, rows: uniqueIds(kept) };
}

/**
 * Il canone mensile e lo sconto che lo azzera sono due righe che si annullano:
 * contarle gonfierebbe sia le spese sia le entrate, quindi non si importano.
 */
function netFees(rows) {
  const month = (r) => r.notes.match(/(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)\s+\d{4}/i)?.[0].toLowerCase();
  const fees = rows.filter((r) => /^canone mensile/i.test(r.description) && r.amountCents < 0 && month(r));
  const drop = new Set();
  for (const fee of fees) {
    const discount = rows.find((r) => !drop.has(r) && /^sconto canone/i.test(r.description)
      && r.amountCents === -fee.amountCents && month(r) === month(fee));
    if (discount) { drop.add(fee); drop.add(discount); }
  }
  return { rows: rows.filter((r) => !drop.has(r)), netted: drop.size / 2 };
}
