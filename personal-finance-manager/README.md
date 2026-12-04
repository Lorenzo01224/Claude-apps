# Personal Finance Manager

Applicazione desktop per Windows per gestire le proprie finanze personali: conti, entrate, uscite e, in seguito, investimenti.

- Funziona in locale. La rete serve solo per aggiornare i prezzi dei titoli (funzione facoltativa, prevista).
- Nessun abbonamento obbligatorio, nessun servizio AI. Dati bancari, quantità e movimenti non vengono inviati a nessuno.
- Il database sta sul computer dell'utente, separato dal programma.

## Stato

**Versione 0.0.2 in verifica.** Gestione di conti e categorie. Movimenti e importazione non ci sono ancora. Architettura e regole di calcolo approvate il 4 dicembre 2026.

## Documentazione

| File | Contenuto |
|---|---|
| [SPECIFICHE.md](SPECIFICHE.md) | Cosa deve fare il programma, regole di calcolo, interfaccia |
| [ARCHITETTURA.md](ARCHITETTURA.md) | Come è costruito: moduli, database, importazione CSV, rischi |
| [ROADMAP.md](ROADMAP.md) | Versioni incrementali e decisioni da approvare |
| [CHANGELOG.md](CHANGELOG.md) | Storia delle modifiche |

## Tecnologie

Python 3.14, PySide6 (interfaccia), SQLite (database), Matplotlib (grafici), openpyxl (file Excel), pytest (test), PyInstaller (eseguibile).

## Come si usa (sviluppo)

Servono Python 3.14 e, solo per installare, la connessione a internet. Dalla cartella `personal-finance-manager`, doppio clic su:

| File | Cosa fa |
|---|---|
| `installa.bat` | Crea l'ambiente virtuale `.venv` e installa le librerie (la prima volta) |
| `test.bat` | Esegue i test |
| `avvia.bat` | Avvia il programma |
| `crea_exe.bat` | Crea l'eseguibile di prova in `dist\PersonalFinanceManager\` |
| `verifica.bat` | Test, eseguibile e controllo del suo avvio; esito in `verifica.log` |

I dati finiscono in `%LOCALAPPDATA%\PersonalFinanceManager\`.

## Privacy

Nel repository entrano solo codice, documentazione e dati di prova **inventati**. Database, estratti conto, CSV, Excel e backup sono esclusi dal `.gitignore`. Il `.gitignore` è una rete di sicurezza, non una garanzia: prima di ogni commit si controlla l'elenco dei file.
