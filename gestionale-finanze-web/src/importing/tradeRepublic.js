/** "Esportazione operazioni" di Trade Republic (.csv). */
import { ImportError, cents, decimalToScaled, tidy, isHolder, findIBAN } from './common.js';

export const REQUIRED = ['date', 'category', 'type', 'amount', 'fee', 'tax', 'currency', 'transaction_id'];

/** CSV con virgolette (RFC 4180). Il separatore si ricava dalla prima riga. */
export function parseCSV(text) {
  const source = text.replace(/^﻿/, '');
  const firstLine = source.slice(0, source.search(/\r?\n|$/));
  const sep = [',', ';', '\t'].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c === '"' && source[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === sep) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && source[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const [header = [], ...body] = rows.filter((r) => r.some((v) => v.trim() !== ''));
  const names = header.map((h) => h.trim());
  return { names, records: body.map((r) => Object.fromEntries(names.map((n, i) => [n, (r[i] ?? '').trim()]))) };
}

const ASSET = { STOCK: 'stock', BOND: 'bond', FUND: 'etf', ETF: 'etf', CRYPTO: 'other', DERIVATIVE: 'other' };

function investment(r, kind, sign, shares) {
  const quantity = Math.abs(decimalToScaled(r.shares || '0', 6) ?? 0) * sign;
  const title = r.description.match(/trade\s+[A-Z0-9]{12}\s+(.*?),\s*quantity/i)?.[1];
  const name = tidy(r.asset_class === 'BOND' && title ? `${title} (${r.name})` : r.name || title || r.symbol || r.description);
  return {
    kind: 'investment',
    op: { kind, isin: /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(r.symbol) ? r.symbol : '', name, assetClass: ASSET[r.asset_class] ?? '', quantity: shares ? quantity : 0 },
  };
}

const LABELS = { buy: 'Acquisto', sell: 'Vendita', dividend: 'Dividendo', coupon: 'Cedola', maturity: 'Rimborso a scadenza', corporate: 'Operazione sul titolo' };

function classify(r, net, holder) {
  const type = r.type.toUpperCase();
  const category = r.category.toUpperCase();
  const cash = (suggested, cat, extra = {}) => ({ kind: 'cash', suggested, category: cat, ...extra });
  const hasAsset = Boolean(r.symbol || r.asset_class);

  if (category === 'TRADING') {
    const sell = type.includes('SELL') || (!type.includes('BUY') && net > 0);
    return investment(r, sell ? 'sell' : 'buy', sell ? -1 : 1, true);
  }
  if (category === 'CORPORATE_ACTION') {
    const shares = decimalToScaled(r.shares || '0', 6) ?? 0;
    return investment(r, type.includes('MATURITY') ? 'maturity' : 'corporate', shares < 0 ? -1 : 1, true);
  }
  if (hasAsset && (type.includes('DIVIDEND') || type.includes('DISTRIBUTION'))) return investment(r, 'dividend', 1, false);
  if (hasAsset && type.includes('INTEREST')) return investment(r, 'coupon', 1, false);
  if (hasAsset && type.includes('MATURITY')) return investment(r, 'maturity', -1, Boolean(r.shares));
  if (type.includes('INTEREST')) return cash(net > 0 ? 'income' : 'expense', net > 0 ? 'inc-interessi' : 'exp-imposte');
  if (type.includes('TRANSFER') || type.includes('PAYIN') || type.includes('PAYOUT')) {
    const counterparty = tidy(r.counterparty_name || r.name);
    const iban = findIBAN(r.counterparty_iban || r.description.match(/\(([^)]+)\)/)?.[1] || '');
    if (holder && isHolder(counterparty, holder)) return cash('transfer', '', { counterparty, iban });
    return cash(net > 0 ? 'income' : 'expense', net > 0 ? 'inc-altro' : 'exp-altro', { counterparty, iban, review: true });
  }
  if (type.includes('REFERRAL') || type.includes('BONUS') || type.includes('REWARD') || type.includes('SAVEBACK')) {
    return net > 0 ? cash('income', 'inc-altro') : cash('expense', 'exp-altro', { review: true });
  }
  if (type.includes('TAX') || type.includes('FEE')) return net < 0 ? cash('expense', 'exp-imposte') : cash('income', 'inc-rimborsi');
  if (type.includes('CARD')) return net < 0 ? cash('expense', 'exp-altro', { review: true }) : cash('income', 'inc-rimborsi');
  return cash(net > 0 ? 'income' : 'expense', net > 0 ? 'inc-altro' : 'exp-altro', { review: true });
}

function describe(r, info) {
  const type = r.type.toUpperCase();
  if (info.kind === 'investment') return `${LABELS[info.op.kind]} · ${info.op.name}`;
  if (info.counterparty !== undefined) return `Bonifico ${info.amount > 0 ? 'da' : 'a'} ${info.counterparty || 'sconosciuto'}`;
  if (type.includes('INTEREST')) return 'Interessi sulla liquidità';
  if (/stamp duty/i.test(r.description)) return 'Imposta di bollo';
  if (type.includes('REFERRAL')) return 'Premio di benvenuto';
  if (type.includes('CARD')) return tidy(r.counterparty_name || r.name || r.description) || 'Pagamento con carta';
  return tidy(r.description) || tidy(r.type);
}

const euro = (c) => (c / 100).toFixed(2).replace('.', ',');

export function parseTradeRepublic(text, { holder = '' } = {}) {
  const { names, records } = parseCSV(text);
  const missing = REQUIRED.filter((n) => !names.includes(n));
  if (missing.length) throw new ImportError(`Colonne mancanti nel file Trade Republic: ${missing.join(', ')}.`);
  const parsed = [];
  let skipped = 0;
  records.forEach((raw, i) => {
    const line = i + 2;
    const r = Object.fromEntries(names.map((n) => [n, raw[n] ?? '']));
    const parts = ['amount', 'fee', 'tax'].map((k) => cents(r[k]));
    if (parts.some((p) => p === null)) throw new ImportError(`Riga ${line}: importo non leggibile.`);
    const [amount, fee, tax] = parts;
    const net = amount + fee + tax;
    if (r.currency && r.currency !== 'EUR') throw new ImportError(`Riga ${line}: valuta «${r.currency}» non gestita (solo euro).`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date)) throw new ImportError(`Riga ${line}: data non leggibile.`);
    if (!r.transaction_id) throw new ImportError(`Riga ${line}: manca l'identificativo dell'operazione.`);
    const info = { ...classify(r, net, holder), amount: net };
    if (info.kind === 'cash' && net === 0) { skipped++; return; }
    if (info.kind === 'investment' && net === 0 && info.op.quantity === 0) { skipped++; return; }
    const notes = [tidy(r.description),
      (fee || tax) && `Importo ${euro(amount)} €${fee ? `, commissioni ${euro(fee)} €` : ''}${tax ? `, imposte ${euro(tax)} €` : ''}`,
      r.original_currency && r.original_currency !== 'EUR' && `Importo originale ${r.original_amount} ${r.original_currency}`]
      .filter(Boolean).join(' · ');
    parsed.push({
      line, date: r.date, valueDate: r.date, amountCents: net,
      description: describe(r, info).slice(0, 200), notes: notes.slice(0, 2000),
      externalId: `tr:${r.transaction_id}`,
      ...info,
      ...(info.kind === 'investment' ? { op: { ...info.op, amountCents: amount, feeCents: fee, taxCents: tax } } : {}),
    });
  });
  return { bank: 'Trade Republic', source: 'trade-republic', holder: '', finalBalance: null, skipped, netted: 0, rows: parsed };
}
