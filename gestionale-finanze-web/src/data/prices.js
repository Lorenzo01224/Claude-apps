/**
 * Fonte dei prezzi: EODHD. Per cambiare fornitore basta riscrivere questo file.
 * Le richieste passano dal server locale (vedi vite.config.js, percorso /eodhd),
 * (o dal programma Windows, desktop/handler.cjs): funzionano lì e con "npm run preview" / "dev".
 * Al fornitore arrivano ISIN o simbolo e la chiave: mai quantità o importi.
 */
import { addMonths, isValidISO, monthKey, todayISO } from '../core/dates.js';
import { PRICE_SCALE, MAX_PRICE } from '../core/tracking.js';

export const pricesAvailable = () => location.protocol === 'app:' || ['localhost', '127.0.0.1'].includes(location.hostname);

const UNREACHABLE = 'Servizio non raggiungibile: controlla la connessione a internet.';
const MESSAGES = {
  502: UNREACHABLE,
  401: 'Chiave non valida: controllala nelle Impostazioni.',
  402: 'Richieste giornaliere esaurite: riprova domani.',
  403: 'Il tuo piano EODHD non consente questa richiesta.',
  404: 'Strumento non trovato.',
  429: 'Troppe richieste ravvicinate: riprova tra poco.',
};

async function request(path, params, apiKey) {
  if (!apiKey) throw new Error('Inserisci la chiave EODHD nelle Impostazioni.');
  if (!pricesAvailable()) throw new Error('Le quotazioni automatiche funzionano solo nel programma installato sul PC.');
  const query = new URLSearchParams({ ...params, api_token: apiKey, fmt: 'json' });
  let response;
  try {
    response = await fetch(`/eodhd/api/${path}?${query}`, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
  } catch {
    throw Object.assign(new Error(UNREACHABLE), { fatal: true });
  }
  if (!response.ok) {
    // chiave errata o limite esaurito: inutile provare gli altri strumenti
    throw Object.assign(new Error(MESSAGES[response.status] ?? `Errore del servizio (${response.status}).`),
      { fatal: [401, 402, 429, 502].includes(response.status) });
  }
  try {
    return await response.json();
  } catch {
    throw new Error('Risposta del servizio non leggibile.');
  }
}

/** Solo quotazioni in euro: per le altre valute servirebbe anche il cambio. */
export function parseListings(json, isin) {
  return (Array.isArray(json) ? json : [])
    .filter((r) => r && r.ISIN === isin && r.Currency === 'EUR' && /^[\w-]+$/.test(r.Code) && /^[\w-]+$/.test(r.Exchange))
    .map((r) => ({
      symbol: `${r.Code}.${r.Exchange}`,
      exchange: r.Exchange,
      name: String(r.Name).slice(0, 200),
      type: r.Type,
      previousClose: Number(r.previousClose) || 0,
      previousCloseDate: r.previousCloseDate ?? '',
    }));
}

export function parseCloses(json) {
  const prices = {};
  for (const row of Array.isArray(json) ? json : []) {
    const price = Math.round(Number(row?.close) * PRICE_SCALE);
    if (isValidISO(row?.date) && row.date <= todayISO() && price > 0 && price <= MAX_PRICE) prices[row.date] = price;
  }
  return prices;
}

export const searchISIN = async (isin, apiKey) => parseListings(await request(`search/${encodeURIComponent(isin)}`, {}, apiKey), isin);

/** Una sola richiesta per simbolo; il piano gratuito copre circa un anno di storico. */
export async function fetchCloses(symbol, since, apiKey) {
  const yearAgo = `${addMonths(monthKey(todayISO()), -12)}-01`;
  return parseCloses(await request(`eod/${encodeURIComponent(symbol)}`, { period: 'd', from: since > yearAgo ? since : yearAgo }, apiKey));
}
