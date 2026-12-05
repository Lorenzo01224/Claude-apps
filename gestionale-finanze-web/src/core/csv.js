/** CSV per Excel in italiano: separatore ";", virgola decimale, BOM UTF-8. */
import { formatDate } from './dates.js';
import { centsToInput } from './money.js';
import { TX_TYPES } from './constants.js';
import { sortByDateDesc } from './finance.js';

function cell(value) {
  let s = String(value ?? '');
  // evita che un testo venga interpretato come formula dal foglio di calcolo
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+,\d{2}$/.test(s)) s = `'${s}`;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function transactionsToCSV(state) {
  const name = (list, id) => list.find((x) => x.id === id)?.name ?? '';
  const rows = [['Data', 'Tipo', 'Importo', 'Descrizione', 'Categoria', 'Conto', 'Conto di destinazione', 'Note', 'ID']];
  for (const t of sortByDateDesc(state.transactions)) {
    rows.push([
      formatDate(t.date), TX_TYPES[t.type].label,
      centsToInput(t.type === 'expense' ? -t.amountCents : t.amountCents),
      t.description, name(state.categories, t.categoryId), name(state.accounts, t.accountId),
      name(state.accounts, t.toAccountId), t.notes, t.id,
    ]);
  }
  return '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
}
