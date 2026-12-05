/**
 * Importi: sempre interi in centesimi. Nessun calcolo in virgola mobile sul denaro.
 */
export const MAX_CENTS = 100_000_000_000_00; // 100 miliardi di euro

/**
 * Converte un testo in centesimi. Accetta il formato italiano ("1.234,56")
 * e il punto decimale ("12.5"). Restituisce null se il testo non è valido.
 */
export function parseAmount(input, { allowNegative = false } = {}) {
  if (typeof input !== 'string') return null;
  let s = input.replace(/[\s€  ]/g, '').replace(/^−/, '-');
  let sign = 1;
  if (s.startsWith('-') || s.startsWith('+')) {
    if (s.startsWith('-')) sign = -1;
    s = s.slice(1);
  }
  if (sign < 0 && !allowNegative) return null;

  let intPart;
  let decPart = '';
  let m;
  if ((m = s.match(/^([1-9]\d{0,2}(?:\.\d{3})+|\d+)(?:,(\d{0,2}))?$/))) {
    // formato italiano: punto = migliaia, virgola = decimali
    intPart = m[1].replace(/\./g, '');
    decPart = m[2] ?? '';
  } else if ((m = s.match(/^(\d+)\.(\d{1,2})$/))) {
    // punto usato come separatore decimale
    intPart = m[1];
    decPart = m[2];
  } else if ((m = s.match(/^,(\d{1,2})$/))) {
    intPart = '0';
    decPart = m[1];
  } else {
    return null;
  }

  const cents = Number(intPart) * 100 + Number(decPart.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents > MAX_CENTS) return null;
  return cents === 0 ? 0 : sign * cents;
}

const eur = new Intl.NumberFormat('it-IT', {
  style: 'currency', currency: 'EUR', useGrouping: 'always',
});
const compact = new Intl.NumberFormat('it-IT', {
  style: 'currency', currency: 'EUR', notation: 'compact', maximumFractionDigits: 1,
});

export const formatMoney = (cents) => eur.format(cents / 100);
export const formatSigned = (cents) => (cents > 0 ? '+' : '') + eur.format(cents / 100);
export const formatCompact = (cents) => compact.format(cents / 100);

/** Testo da mettere in un campo di input: "1234,56". */
export function centsToInput(cents) {
  const abs = Math.abs(cents);
  return `${cents < 0 ? '-' : ''}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`;
}

export function formatPercent(value, { signed = false } = {}) {
  const text = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value);
  return `${signed && value > 0 ? '+' : ''}${text}%`;
}

export const sum = (values) => values.reduce((a, b) => a + b, 0);
