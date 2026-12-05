/** Validazione dei dati inseriti nei moduli. Restituisce { campo: messaggio }. */
import { isValidISO, todayISO } from './dates.js';
import { MAX_CENTS } from './money.js';

const isCents = (v) => Number.isSafeInteger(v) && Math.abs(v) <= MAX_CENTS;

export function validateTransaction(t, { accounts, categories }) {
  const errors = {};
  const ids = new Set(accounts.map((a) => a.id));
  if (!['income', 'expense', 'transfer'].includes(t.type)) errors.type = 'Scegli il tipo di operazione.';
  if (!isCents(t.amountCents) || t.amountCents <= 0) errors.amount = 'Inserisci un importo maggiore di zero (es. 12,50).';
  if (!t.description?.trim()) errors.description = 'Inserisci una descrizione.';
  if (!ids.has(t.accountId)) errors.accountId = 'Scegli un conto.';
  if (!isValidISO(t.date)) errors.date = 'Data non valida: usa GG/MM/AAAA.';
  if (t.type === 'transfer') {
    if (!ids.has(t.toAccountId)) errors.toAccountId = 'Scegli il conto di destinazione.';
    else if (t.toAccountId === t.accountId) errors.toAccountId = 'I due conti devono essere diversi.';
  } else if (!categories.some((c) => c.id === t.categoryId && c.type === t.type)) {
    errors.categoryId = 'Scegli una categoria.';
  }
  return errors;
}

function validateBalanceDate(date, errors) {
  if (!isValidISO(date)) errors.date = 'Data non valida: usa GG/MM/AAAA.';
  else if (date > todayISO()) errors.date = 'La data di aggiornamento non può essere futura.';
}

export function validateAccount(a) {
  const errors = {};
  if (!a.name?.trim()) errors.name = 'Inserisci il nome del conto.';
  if (!a.bank?.trim()) errors.bank = 'Inserisci banca o istituto (per i contanti puoi scrivere "Contanti").';
  if (!a.type) errors.type = 'Scegli la tipologia.';
  return errors;
}

export function validateBalance({ valueCents, date }) {
  const errors = {};
  if (!isCents(valueCents)) errors.balance = 'Saldo non valido (es. 1.250,00).';
  validateBalanceDate(date, errors);
  return errors;
}

export function validateInvestment(i) {
  const errors = {};
  if (!i.name?.trim()) errors.name = 'Inserisci il nome dello strumento.';
  if (!i.platform?.trim()) errors.platform = 'Inserisci piattaforma o intermediario.';
  if (!i.type) errors.type = 'Scegli la tipologia.';
  return errors;
}

export function validateInvestmentValue({ capitalCents, valueCents, date }) {
  const errors = {};
  if (!isCents(capitalCents) || capitalCents < 0) errors.capital = 'Capitale investito non valido.';
  if (!isCents(valueCents) || valueCents < 0) errors.value = 'Valore attuale non valido.';
  validateBalanceDate(date, errors);
  return errors;
}
