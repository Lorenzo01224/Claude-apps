# Finanze: gestionale finanziario personale

Rispondi in italiano. L'utente usa Windows e il programma installato (Electron).

## Regole concordate
- Nessun servizio AI, nessun abbonamento, nessun cloud, nessuna credenziale bancaria.
- Unica chiamata esterna: quotazioni EODHD (facoltative, chiave inserita dall'utente nell'app). La chiave non va mai chiesta in chat, salvata nei file o nel repository.
- Repository pubblico: niente dati personali (importi, ISIN reali, percorsi del PC).
- I saldi dei conti sono manuali: movimenti e investimenti non li modificano.
- I trasferimenti sono esclusi dalle statistiche; investimenti separati dalla liquidità.
- Gli aggiornamenti non devono far perdere i dati: indirizzo fisso `app://finanze`, migrazioni in `src/data/db.js`, backup compatibili.

## Comandi
`npm ci`, `npm test`, `npm run build`, `npm run desktop` (installazione in `dist-desktop/`, serve `makensis`).
A ogni versione aggiorna `package.json`, `package-lock.json`, `src/core/constants.js`, README.

## Da fare
- Obbligazioni come investimento con valore (oggi i BTP compaiono solo tra le operazioni su titoli importate), solo se l'utente ne compra.
- Collegare le operazioni importate agli investimenti seguiti con ISIN (oggi restano un registro separato).

## Importazione (1.4.0)
Codice in `src/importing/` (lettura .xlsx senza librerie, CSV, regole Fineco e Trade Republic, anteprima) e `src/modules/transactions/import.js`. Test solo con dati inventati in `tests/import.test.js`: i file reali dell'utente non vanno mai nel repository.
Bonifici tra conti propri verso conti non inseriti: restano trasferimenti verso i conti automatici di `AUTO_ACCOUNTS` ("Altri conti a mio nome", "Contanti"), creati da `importStatement` con saldo 0 e tolti da `undoImport` se inutilizzati (1.5.1). Mai trasformarli in entrate/uscite.

## Budget e analisi (1.5.0)
Logica pura in `src/core/insights.js` (beneficiari, ricorrenti, medie, previsione, budget, regole), pagina `src/modules/budget/`, regole in Impostazioni e in `src/importing/plan.js`. Budget e regole sono in `settings` (`budgets`, `rules`). Test in `tests/insights.test.js`.

## Mai verificato
Installazione e avvio su Windows (finché l'utente non conferma); download reale dei prezzi da EODHD; Edge/Firefox; importazione dei file reali dentro il programma installato.
