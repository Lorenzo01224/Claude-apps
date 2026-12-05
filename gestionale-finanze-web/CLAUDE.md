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
- Importazione movimenti Fineco (.xlsx) e Trade Republic (.csv); riferimento: commit 177a237, cartella `personal-finance-manager`.
- Obbligazioni, solo se l'utente ne compra.

## Mai verificato
Installazione e avvio su Windows (finché l'utente non conferma); download reale dei prezzi da EODHD; Edge/Firefox.
