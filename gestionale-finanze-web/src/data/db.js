/**
 * Accesso a IndexedDB. Espone un "adapter" con tre operazioni:
 *   readAll() · write(ops) · persistent
 * Ogni write è una singola transazione: o riesce tutta o non cambia nulla.
 */
export const DB_NAME = 'finanze-personali';
export const DB_VERSION = 2;
export const STORES = ['accounts', 'investments', 'snapshots', 'transactions', 'categories', 'settings', 'investmentOps', 'imports'];

/** Migrazioni dello schema: per un nuovo modulo (es. budget) aggiungere una voce. */
const MIGRATIONS = {
  1: (db) => ['accounts', 'investments', 'snapshots', 'transactions', 'categories', 'settings']
    .forEach((name) => db.createObjectStore(name, { keyPath: 'id' })),
  // 1.4.0: operazioni su titoli importate e storico delle importazioni. I dati esistenti restano.
  2: (db) => ['investmentOps', 'imports']
    .filter((name) => !db.objectStoreNames.contains(name))
    .forEach((name) => db.createObjectStore(name, { keyPath: 'id' })),
};

const done = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error ?? new Error('Transazione annullata'));
});

function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (e) => {
      for (let v = e.oldVersion + 1; v <= DB_VERSION; v++) MIGRATIONS[v](request.result, request.transaction);
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => { request.result.close(); location.reload(); };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  });
}

export async function indexedDBAdapter() {
  const db = await open();
  return {
    persistent: true,
    async readAll() {
      const tx = db.transaction(STORES, 'readonly');
      const requests = STORES.map((s) => tx.objectStore(s).getAll());
      await done(tx);
      return Object.fromEntries(STORES.map((s, i) => [s, requests[i].result]));
    },
    async write(ops) {
      const tx = db.transaction(STORES, 'readwrite');
      try {
        for (const op of ops) {
          const store = tx.objectStore(op.store);
          if (op.type === 'put') store.put(op.value);
          else if (op.type === 'delete') store.delete(op.id);
          else if (op.type === 'clear') store.clear();
        }
      } catch (error) {
        tx.abort();
        throw error;
      }
      await done(tx);
    },
  };
}

/** Ripiego se il browser blocca IndexedDB: i dati NON sopravvivono alla chiusura. */
export function memoryAdapter() {
  const data = Object.fromEntries(STORES.map((s) => [s, new Map()]));
  return {
    persistent: false,
    async readAll() {
      return Object.fromEntries(STORES.map((s) => [s, structuredClone([...data[s].values()])]));
    },
    async write(ops) {
      for (const op of ops) {
        if (op.type === 'put') data[op.store].set(op.value.id, structuredClone(op.value));
        else if (op.type === 'delete') data[op.store].delete(op.id);
        else data[op.store].clear();
      }
    },
  };
}

export async function createAdapter() {
  try {
    return await indexedDBAdapter();
  } catch (error) {
    console.warn('IndexedDB non disponibile', error);
    return memoryAdapter();
  }
}
