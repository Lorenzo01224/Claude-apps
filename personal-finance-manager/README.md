# Personal Finance Manager

Applicazione desktop per Windows per gestire le proprie finanze personali: conti, entrate, uscite e, in seguito, investimenti.

- Funziona in locale. La rete serve solo per aggiornare i prezzi dei titoli (funzione facoltativa, prevista).
- Nessun abbonamento obbligatorio, nessun servizio AI. Dati bancari, quantità e movimenti non vengono inviati a nessuno.
- Il database sta sul computer dell'utente, separato dal programma.

## Stato

**Fase 1 - Progettazione.** Non esiste ancora codice applicativo. Architettura e regole di calcolo approvate il 4 dicembre 2026.

## Documentazione

| File | Contenuto |
|---|---|
| [SPECIFICHE.md](SPECIFICHE.md) | Cosa deve fare il programma, regole di calcolo, interfaccia |
| [ARCHITETTURA.md](ARCHITETTURA.md) | Come è costruito: moduli, database, importazione CSV, rischi |
| [ROADMAP.md](ROADMAP.md) | Versioni incrementali e decisioni da approvare |
| [CHANGELOG.md](CHANGELOG.md) | Storia delle modifiche |

## Tecnologie

Python 3.13, PySide6 (interfaccia), SQLite (database), Matplotlib (grafici), openpyxl (file Excel), pytest (test), PyInstaller (eseguibile).

## Privacy

Nel repository entrano solo codice, documentazione e dati di prova **inventati**. Database, estratti conto, CSV, Excel e backup sono esclusi dal `.gitignore`. Il `.gitignore` è una rete di sicurezza, non una garanzia: prima di ogni commit si controlla l'elenco dei file.
