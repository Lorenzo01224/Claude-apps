/** Scarica i prezzi mancanti: al massimo una volta al giorno per simbolo, salvo richiesta esplicita. */
import { fetchCloses, pricesAvailable } from '../data/prices.js';
import { todayISO } from '../core/dates.js';

let queue = Promise.resolve();
const weekBefore = (iso) => new Date(Date.parse(iso) - 7 * 864e5).toISOString().slice(0, 10);

export function refreshPrices(repo, { force = false } = {}) {
  // in coda: uno strumento aggiunto durante uno scarico viene gestito subito dopo
  const result = queue.then(() => run(repo, force));
  queue = result.catch(() => {});
  return result;
}

async function run(repo, force) {
  const result = { updated: 0, error: '' };
  const { apiKey } = repo.state.settings;
  if (!apiKey || !pricesAvailable()) return result;
  const today = todayISO();
  const bySymbol = new Map();
  for (const inv of repo.state.investments) {
    const t = inv.tracking;
    if (!t || (!force && t.lastFetch === today)) continue;
    // qualche giorno prima del primo acquisto, così c'è subito l'ultima chiusura
    const first = weekBefore(t.lots.map((l) => l.date).sort()[0]);
    // si riparte da qualche giorno prima dell'ultimo scarico, per non lasciare buchi
    const since = t.lastFetch ? weekBefore(t.lastFetch) : first;
    const from = since > first ? since : first;
    const known = bySymbol.get(t.symbol);
    bySymbol.set(t.symbol, known && known < from ? known : from);
  }
  for (const [symbol, since] of bySymbol) {
    try {
      await repo.applyPrices(symbol, await fetchCloses(symbol, since, apiKey), today, since);
      result.updated++;
    } catch (error) {
      result.error = `${symbol}: ${error.message}`;
      if (error.fatal) break;
    }
  }
  return result;
}
