# Changelog

Il formato segue il versionamento semantico.

## [0.0.3] - 2026-12-04

### Aggiunto
- Pagina Importa: lista movimenti Fineco (.xlsx) ed esportazione Trade Republic (.csv), anteprima, creazione del conto con saldo di partenza calcolato dal saldo attuale, data da cui importare, esclusione dei doppioni, annullamento di un'importazione. Backup automatico prima di importare e di annullare.
- Classificazione automatica di tipo e categoria, con segnalazione "Da controllare".
- Pagina Movimenti con filtri, ricerca e correzione di tipo e categoria anche su più righe.
- Saldo attuale nella pagina Conti.
- Migrazione 003 (colonna `needs_review`) e dipendenza `openpyxl`.
- `verifica.bat` aggiorna le librerie prima dei test.

## [0.0.2] - 2026-12-04

### Aggiunto
- Menu laterale con le pagine Conti e Categorie.
- Creazione, modifica, archiviazione ed eliminazione (solo se mai usati) di conti e categorie.
- Categorie iniziali (migrazione 002).
- Lettura e scrittura degli importi in formato italiano, in centesimi interi.
- Pulsanti standard in italiano; messaggio per gli errori imprevisti.
- `verifica.bat` e opzione `--verifica` per controllare che l'eseguibile parta.

## [0.0.1] - 2026-12-04

### Aggiunto
- Struttura del progetto (Python 3.14, PySide6) e script Windows.
- Database SQLite con migrazioni, backup prima degli aggiornamenti e annullamento in caso di errore.
- Finestra principale senza funzioni.
- Test automatici su database, cartelle dati e finestra.

## Progettazione

### Aggiunto
- Documentazione iniziale: README, specifiche, architettura, roadmap.
- `.gitignore` per escludere dati personali e finanziari.
- Approvazione dell'architettura; progetto dei prezzi online facoltativi.
