/** Funzioni condivise dalla lettura degli estratti conto delle banche. */

export class ImportError extends Error {}

/**
 * Testo decimale ("-4769.800000", "1,000000") -> intero scalato (es. centesimi),
 * arrotondato a metà per eccesso, senza passare dalla virgola mobile.
 */
export function decimalToScaled(value, decimals, { comma = false } = {}) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    return Math.round(Number((value * 10 ** decimals).toPrecision(15)));
  }
  let s = String(value ?? '').trim().replace(/\s/g, '');
  if (s === '') return 0;
  if (comma) s = s.replace(/\./g, '').replace(',', '.');
  const m = s.match(/^([+-])?(\d*)(?:\.(\d*))?$/);
  if (!m || (m[2] === '' && !m[3])) return null;
  const digits = (m[3] ?? '').padEnd(decimals + 1, '0');
  let n = Number(m[2] || '0') * 10 ** decimals + Number(digits.slice(0, decimals) || '0');
  if (Number(digits[decimals]) >= 5) n += 1;
  if (!Number.isSafeInteger(n)) return null;
  return m[1] === '-' && n !== 0 ? -n : n;
}

export const cents = (value, options) => decimalToScaled(value, 2, options);

/** Impronta breve e stabile (cyrb53), per riconoscere un movimento già importato. */
export function fingerprint(text) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

/** Solo lettere e cifre, minuscole: "LO RENZO  Rossi" -> "lorenzorossi". */
export const compact = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

export const tidy = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

function permutations(list) {
  if (list.length <= 1) return [list];
  return list.flatMap((item, i) => permutations([...list.slice(0, i), ...list.slice(i + 1)]).map((rest) => [item, ...rest]));
}

/**
 * Riconosce l'intestatario in un nome scritto dalla banca, anche con l'ordine
 * invertito (cognome nome) o con spazi inseriti a metà parola.
 */
export function isHolder(name, holder) {
  const target = compact(name);
  const words = tidy(holder).split(' ').map(compact).filter(Boolean);
  if (!target || !words.length || words.length > 5) return false;
  return permutations(words).some((p) => p.join('') === target);
}

/** Espressione che accetta spazi tra le lettere (le banche spezzano le righe a metà parola). */
export const loose = (word) => [...word].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s?');

/** Primo IBAN contenuto nel testo, senza spazi. */
export function findIBAN(text) {
  const flat = String(text ?? '').replace(/\s/g, '').toUpperCase();
  return flat.match(/IT\d{2}[A-Z]\d{10}[0-9A-Z]{12}/)?.[0] ?? flat.match(/[A-Z]{2}\d{2}[0-9A-Z]{11,30}/)?.[0] ?? '';
}

/** Codice ABI di un IBAN italiano, che identifica la banca. */
export const abiOf = (iban) => (/^IT\d{2}[A-Z]\d{5}/.test(iban) ? iban.slice(5, 10) : '');

/** Banche riconoscibili dal codice ABI (dati pubblici). */
export const BANKS_BY_ABI = { '03015': 'Fineco' };

/** Aggiunge un indice ai doppioni esatti nello stesso file, così restano distinti. */
export function uniqueIds(rows) {
  const seen = new Map();
  for (const row of rows) {
    const n = seen.get(row.externalId) ?? 0;
    seen.set(row.externalId, n + 1);
    if (n) row.externalId = `${row.externalId}#${n + 1}`;
  }
  return rows;
}
