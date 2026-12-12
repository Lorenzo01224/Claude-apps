/** Riconosce il file della banca e lo traduce in righe comuni. */
import { readXlsxRows } from './xlsx.js';
import { parseFineco, findHeader } from './fineco.js';
import { parseTradeRepublic, REQUIRED as TR_COLUMNS } from './tradeRepublic.js';
import { ImportError } from './common.js';

export { ImportError };
export const MAX_FILE = 20 * 1024 * 1024;

/** `buffer` è il contenuto del file (ArrayBuffer). */
export async function readStatement(fileName, buffer, { holder = '' } = {}) {
  if (buffer.byteLength > MAX_FILE) throw new ImportError('File troppo grande per un estratto conto.');
  const name = fileName.toLowerCase();
  try {
    if (name.endsWith('.xlsx')) {
      const rows = await readXlsxRows(buffer);
      if (findHeader(rows) >= 0) return parseFineco(rows, { holder });
    } else if (name.endsWith('.csv')) {
      const text = new TextDecoder('utf-8').decode(buffer);
      const header = text.replace(/^﻿/, '').split(/\r?\n/, 1)[0];
      if (TR_COLUMNS.every((c) => header.includes(c))) return parseTradeRepublic(text, { holder });
    }
  } catch (error) {
    if (error instanceof ImportError) throw error;
    throw new ImportError(`Non riesco a leggere il file: ${error.message}`);
  }
  throw new ImportError('Formato non riconosciuto. Leggo la lista movimenti Fineco (.xlsx) e l\'esportazione operazioni di Trade Republic (.csv), senza modifiche.');
}
