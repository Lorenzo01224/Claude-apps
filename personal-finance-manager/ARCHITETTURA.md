# Architettura

## 1. Idea di base: quattro strati

Come in HTML e CSS si separano contenuto e aspetto, qui si separano schermate, regole e dati.

```
ui            finestre e pulsanti (PySide6)
 |
services      le operazioni: "importa file", "crea trasferimento"
 |
repositories  le uniche parti che scrivono query SQL
 |
SQLite        il file del database
```

- `domain` contiene i concetti (denaro, conto, movimento) e non dipende da nulla.
- `importing` legge i file e li trasforma in movimenti; non scrive nel database.
- La `ui` non esegue mai SQL. Così i calcoli si testano senza aprire finestre e cambiare una schermata non rompe i conti.

## 2. Struttura delle cartelle

```
personal-finance-manager/
  README.md  SPECIFICHE.md  ARCHITETTURA.md  ROADMAP.md  CHANGELOG.md
  .gitignore
  pyproject.toml              dipendenze e versione
  src/pfm/
    __main__.py               punto di avvio
    app.py                    collega i pezzi
    paths.py                  dove stanno dati e backup
    domain/                   money.py, models.py, errors.py
    db/                       connection.py, transaction.py, migrator.py, migrations/*.sql
    repositories/             accounts.py, categories.py, transactions.py
    services/                 accounts.py, transactions.py, transfers.py,
                              importing.py, dashboard.py, backup.py
    importing/                reader.py, rows.py, fineco.py, trade_republic.py
    ui/                       main_window.py, theme.qss, pages/, dialogs/, widgets/
  tests/
    fixtures/synthetic/       solo file di esempio inventati
```

I file si creano quando servono, non tutti vuoti all'inizio. Il codice (nomi di funzioni e tabelle) è in inglese, l'interfaccia in italiano.

## 3. Scelte tecniche

| Scelta | Perché | Alternativa scartata |
|---|---|---|
| Python 3.14 | Riceve ancora correzioni ordinarie ed è supportata da PySide6 e PyInstaller | 3.13: ormai solo correzioni di sicurezza. 3.15: appena uscita |
| PySide6 con Qt Widgets | Tabelle e moduli solidi; lo stile si scrive in QSS, molto simile al CSS | Tkinter (limitato), QML (un altro linguaggio da imparare) |
| `sqlite3` incluso in Python, SQL scritto a mano | Nessuna dipendenza, si impara cosa succede davvero | ORM come SQLAlchemy: potente ma un livello in più da capire |
| Moduli `csv` e `openpyxl` per l'importazione | Controllo riga per riga, errori spiegabili, niente conversioni automatiche in numeri decimali approssimati | Pandas: indovina i tipi e usa i `float`. Rinviato ai report, se servirà |
| Matplotlib | Barre e linee semplici, molta documentazione | PyQtGraph: più veloce, adatto a grafici in tempo reale che qui non servono |
| PyInstaller in modalità cartella | Avvio più rapido e di norma meno falsi allarmi dell'antivirus | File unico .exe: si scompatta a ogni avvio |

**Nota su Pandas:** era tra le tecnologie preferite. La proposta di non usarlo nella 0.1.0 va approvata.

### Il denaro non si salva con i decimali del computer

In Python `0.1 + 0.2` dà `0.30000000000000004`. Perciò:

- gli importi sono **numeri interi in centesimi** (12,34 € = `1234`);
- quantità e prezzi dei titoli sono interi moltiplicati per 100.000.000 (8 decimali);
- nei calcoli si usa `Decimal`, mai `float`;
- l'arrotondamento è definito in un solo punto (`money.py`).

## 4. Database

Uno schema completo fin da ora evita di dover rifare le tabelle dei movimenti quando arriveranno gli investimenti. Nella 0.1.0 si creano solo le tabelle della prima migrazione; quelle degli investimenti arrivano con la loro migrazione.

```
accounts 1---N transactions N---1 categories
                 |    |    \
   transfers 1---+    |     +---1 import_batches N---1 import_profiles
                      |
        investment_operations N---1 instruments 1---N instrument_prices
```

### Migrazione 001 (versione 0.1.0)

```sql
-- schema:001
CREATE TABLE accounts (
    id                    INTEGER PRIMARY KEY,
    name                  TEXT    NOT NULL UNIQUE,
    institution           TEXT,
    account_type          TEXT    NOT NULL
                          CHECK (account_type IN ('checking','savings','cash','card','broker','other')),
    currency              TEXT    NOT NULL DEFAULT 'EUR',
    opening_balance_cents INTEGER NOT NULL DEFAULT 0,
    opening_date          TEXT    NOT NULL,
    archived              INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0,1)),
    created_at            TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE categories (
    id        INTEGER PRIMARY KEY,
    parent_id INTEGER REFERENCES categories(id),
    name      TEXT    NOT NULL,
    kind      TEXT    NOT NULL CHECK (kind IN ('income','expense','investment_income')),
    archived  INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0,1))
);
CREATE UNIQUE INDEX ux_categories_name ON categories (IFNULL(parent_id,0), kind, name);

CREATE TABLE import_profiles (
    id          INTEGER PRIMARY KEY,
    name        TEXT    NOT NULL UNIQUE,
    config_json TEXT    NOT NULL,
    builtin     INTEGER NOT NULL DEFAULT 0 CHECK (builtin IN (0,1))
);

CREATE TABLE import_batches (
    id          INTEGER PRIMARY KEY,
    account_id  INTEGER NOT NULL REFERENCES accounts(id),
    profile_id  INTEGER REFERENCES import_profiles(id),
    file_name   TEXT    NOT NULL,
    file_sha256 TEXT    NOT NULL,
    imported_at TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE transfers (
    id         INTEGER PRIMARY KEY,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE transactions (
    id                 INTEGER PRIMARY KEY,
    account_id         INTEGER NOT NULL REFERENCES accounts(id),
    booking_date       TEXT    NOT NULL,
    value_date         TEXT,
    amount_cents       INTEGER NOT NULL,
    kind               TEXT    NOT NULL
                       CHECK (kind IN ('income','expense','transfer','investment',
                                       'investment_income','adjustment')),
    category_id        INTEGER REFERENCES categories(id),
    transfer_id        INTEGER REFERENCES transfers(id),
    description        TEXT    NOT NULL DEFAULT '',
    counterparty       TEXT,
    notes              TEXT,
    original_amount    TEXT,
    original_currency  TEXT,
    source             TEXT    NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','import')),
    import_batch_id    INTEGER REFERENCES import_batches(id),
    external_id        TEXT,
    fingerprint        TEXT,
    raw_data_json      TEXT,
    created_at         TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at         TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at         TEXT
);
CREATE INDEX ix_tx_account_date ON transactions (account_id, booking_date);
CREATE INDEX ix_tx_category     ON transactions (category_id);
CREATE INDEX ix_tx_fingerprint  ON transactions (account_id, fingerprint);
CREATE UNIQUE INDEX ux_tx_external ON transactions (account_id, external_id)
    WHERE external_id IS NOT NULL;
```

### Migrazioni 002 e 003

La 002 inserisce le categorie iniziali. La 003 (versione 0.0.3) aggiunge a `transactions` la colonna `needs_review`: 1 se la classificazione automatica va controllata.

### Migrazione investimenti (prevista, da rivedere in Fase 4)

```sql
-- schema:002
CREATE TABLE instruments (
    id         INTEGER PRIMARY KEY,
    isin       TEXT UNIQUE,
    name       TEXT NOT NULL,
    type       TEXT NOT NULL CHECK (type IN ('stock','etf','bond','btp','fund','crypto','other')),
    currency   TEXT NOT NULL DEFAULT 'EUR',
    price_mode TEXT NOT NULL DEFAULT 'per_unit'
               CHECK (price_mode IN ('per_unit','percent_of_nominal')),
    maturity_date TEXT
);

CREATE TABLE investment_operations (
    id                     INTEGER PRIMARY KEY,
    account_id             INTEGER NOT NULL REFERENCES accounts(id),
    instrument_id          INTEGER NOT NULL REFERENCES instruments(id),
    transaction_id         INTEGER REFERENCES transactions(id),
    op_type                TEXT NOT NULL
                           CHECK (op_type IN ('buy','sell','dividend','coupon','redemption',
                                              'fee','tax','split','transfer_in','transfer_out')),
    trade_date             TEXT NOT NULL,
    quantity_e8            INTEGER,
    price_e8               INTEGER,
    gross_cents            INTEGER,
    fee_cents              INTEGER NOT NULL DEFAULT 0,
    tax_cents              INTEGER NOT NULL DEFAULT 0,
    accrued_interest_cents INTEGER NOT NULL DEFAULT 0,
    fx_rate                TEXT
);

CREATE TABLE instrument_symbols (
    instrument_id INTEGER NOT NULL REFERENCES instruments(id),
    provider      TEXT    NOT NULL,
    symbol        TEXT    NOT NULL,
    PRIMARY KEY (instrument_id, provider)
);

CREATE TABLE instrument_prices (
    instrument_id INTEGER NOT NULL REFERENCES instruments(id),
    price_date    TEXT    NOT NULL,
    price_e8      INTEGER NOT NULL,
    source        TEXT    NOT NULL DEFAULT 'manual',
    PRIMARY KEY (instrument_id, price_date)
);
```

### Perché così

- **Il saldo non è salvato:** si calcola ogni volta, quindi non può andare fuori sincronia.
- **Le posizioni in titoli non sono salvate:** si ricavano dalle operazioni.
- **Un trasferimento** sono due movimenti con lo stesso `transfer_id`. Un movimento di tipo trasferimento senza `transfer_id` è valido (l'altro conto non è seguito).
- **`deleted_at`:** un movimento eliminato resta nascosto, così una nuova importazione non lo fa ricomparire.
- **`raw_data_json`:** conserva la riga originale della banca. In Fase 4 gli acquisti importati con la 0.1.0 potranno diventare operazioni sui titoli senza ricaricare i file.
- **ISIN facoltativo ma unico:** non tutti gli strumenti (per esempio le criptovalute) ne hanno uno. Il programma ne controlla il formato e la cifra di controllo.
- **Obbligazioni e BTP:** la quantità è il valore nominale e il prezzo è mostrato in percentuale (99,50 significa 99,50% del nominale). Ogni profilo converte il formato della propria fonte in questa convenzione. Il rateo di cedola è salvato a parte.

### Dove stanno i dati

`%LOCALAPPDATA%\PersonalFinanceManager\` con `data\pfm.db`, `backups\`, `logs\`. Mai accanto all'eseguibile, mai in Git. I log non contengono importi né descrizioni.

Il database **non va tenuto in una cartella sincronizzata** (OneDrive e simili) mentre il programma è aperto: rischio di corruzione. I backup invece si possono copiare dove si vuole.

### Aggiornamenti senza perdere dati

La versione dello schema è in `PRAGMA user_version`. All'avvio: backup, poi migrazioni mancanti in una transazione; se falliscono si torna indietro. Un programma vecchio davanti a un database più nuovo si rifiuta di aprirlo. `PRAGMA foreign_keys = ON` a ogni connessione. I backup usano la funzione di backup di SQLite, non la copia del file.

## 5. Importazione universale

**Stato (0.0.3):** esistono due lettori dedicati, `fineco.py` e `trade_republic.py`, che producono le stesse righe (`ParsedRow`); anteprima, duplicati, scrittura e annullamento sono comuni (`services/importing.py`). I profili configurabili dall'utente descritti qui sotto arrivano nella 0.0.5.

### Percorso di un file

1. **Lettura:** CSV o XLSX diventano una griglia di righe di testo.
2. **Profilo:** riconosciuto dalle intestazioni; l'utente può cambiarlo.
3. **Interpretazione:** date, importi e tipo; ogni riga diventa valida, scartata (con il motivo) o errata.
4. **Duplicati:** confronto con il database.
5. **Anteprima:** totali e righe, correggibili.
6. **Conferma:** scrittura in un'unica transazione, registrata in `import_batches` e annullabile.

Supportare un'altra banca significa creare un profilo, non scrivere codice.

### Cosa contiene un profilo

Formato file, codifica, separatore, riga delle intestazioni (cercata per nome, perché alcuni file hanno righe introduttive), separatore decimale, formato data, mappa delle colonne, righe da ignorare, regole per il tipo di movimento, e il **modo importo**:

- una colonna con segno;
- due colonne entrate/uscite;
- somma di più componenti (importo + commissione + tassa).

### Profilo Fineco

- File Excel (.xlsx). Le intestazioni sono precedute da righe introduttive: il profilo le cerca per nome, non per numero di riga.
- Colonne: `Data_Operazione`, `Data_Valuta`, `Entrate`, `Uscite`, `Descrizione`, `Descrizione_Completa`, `Stato`, `Moneymap`.
- `Entrate` è positiva, `Uscite` negativa.
- `Descrizione` indica il genere di operazione e serve a proporre il tipo di movimento: pagamenti e addebiti -> uscita; compravendita di titoli -> investimento; bonifici -> da controllare.
- `Moneymap` è la categoria assegnata dalla banca: si usa per proporre la categoria e si conserva con la riga originale.
- Non c'è un identificativo del movimento: contro i duplicati si usa l'impronta.
- I movimenti non contabilizzati vanno scartati.

### Profilo Trade Republic

- CSV in UTF-8, separatore virgola, valori tra virgolette, punto decimale. Intestazioni:

```
datetime,date,account_type,category,type,asset_class,name,symbol,shares,price,amount,fee,tax,
currency,original_amount,original_currency,fx_rate,description,transaction_id,
counterparty_name,counterparty_iban,payment_reference,mcc_code
```

- Come data si usa la colonna `date`.
- `transaction_id` serve contro i duplicati.
- Un unico file contiene conto e titoli.

| category / type | Tipo proposto |
|---|---|
| CASH / trasferimenti in entrata e uscita | da controllare |
| TRADING / BUY, SELL | investimento |
| CASH / FINAL_MATURITY | investimento (rimborso) |
| CORPORATE_ACTION | nessun effetto sul denaro |
| CASH / DIVIDEND, INTEREST_PAYMENT | rendimento |
| CASH / TAX_OPTIMIZATION | rettifica |

- Ipotesi da confermare confrontando il saldo con l'app: effetto sul saldo = `amount + fee + tax`.
- Obbligazioni: il prezzo è una frazione del nominale (0,99 corrisponde a 99%). Va verificato se `amount` includa il rateo di cedola.
- Un tipo sconosciuto va mostrato "da controllare", senza bloccare il file né essere indovinato.

I lettori si considerano confermati solo dopo il confronto del saldo con quello mostrato dalla banca.

### Duplicati

- Se c'è un identificativo della banca: si usa quello.
- Altrimenti: impronta di conto, data, importo e descrizione normalizzata, calcolata sui dati originali (modificare un movimento non la cambia).
- Due caffè identici lo stesso giorno sono legittimi: si confronta **quante volte** l'impronta compare nel file e nel database.
- I casi dubbi si mostrano all'utente. Se la banca cambia il testo di una descrizione, il duplicato può sfuggire: la verifica saldo serve a scoprirlo.

## 6. Test

`pytest` su denaro, lettura dei file, profili, duplicati, calcolo di saldo e totali, trasferimenti, migrazioni. File di prova inventati. Controllo manuale dell'interfaccia e dell'eseguibile a ogni versione.

## 7. Rischi e decisioni che possono creare problemi

| Rischio | Cosa si fa |
|---|---|
| Le banche cambiano il formato dei file | Profili modificabili, errore chiaro se manca una colonna |
| Trasferimenti non riconosciuti gonfiano entrate e uscite | Collegamento manuale dalla 0.1.0, suggerimenti dalla 0.2.0 |
| Database non cifrato: chi accede al PC può leggerlo | Account Windows protetto e BitLocker, se disponibile. La cifratura nel programma si può valutare dopo |
| Perdita del disco | Backup copiati su un supporto esterno |
| Più valute | I campi ci sono, ma la 0.1.0 gestisce solo conti in EUR |
| Un servizio di prezzi cambia limiti, diventa a pagamento o chiude | Fornitori intercambiabili; inserimento manuale sempre disponibile |
| Strumenti non coperti (in particolare singoli BTP e obbligazioni) | Prezzo manuale o da file, con data in vista |
| Costo medio e rendimenti | Il programma non è uno strumento fiscale: i risultati possono differire da quelli del broker |
| Eseguibile non firmato | Windows o l'antivirus possono avvisare; si prova l'eseguibile presto |
| Licenza di Qt/PySide6 (LGPL) | Nessun problema per uso personale; se si distribuisce ad altri vanno rispettati gli obblighi della licenza |
| Repository pubblico | Solo codice e dati inventati; consigliato renderlo privato |
| Progetto dentro un repository condiviso con altre app | I tag Git valgono per tutto il repository: si usano nomi come `pfm-v0.1.0` |

## 8. Prezzi online

```
services/prices.py --> prices/provider.py (interfaccia comune)
                          |-- manual / file   (sempre disponibile)
                          |-- servizio online (sostituibile)
```

Il resto del programma non sa da dove arriva un prezzo. Cambiare fornitore significa scrivere un solo modulo.

### Fornitori candidati (informazioni del 4 dicembre 2026, da provare prima di scegliere)

| Servizio | Uso possibile | Limiti e dubbi |
|---|---|---|
| [OpenFIGI](https://www.openfigi.com/api/documentation) | Da ISIN a simbolo di borsa | Gratuito anche senza chiave; non fornisce prezzi |
| [EODHD](https://eodhd.com/financial-apis/api-for-historical-data-and-volumes) | Prezzi di chiusura di azioni ed ETF | Piano gratuito: 20 richieste al giorno, un anno di storico, uso personale. Copertura delle borse europee e dei BTP nel piano gratuito **non confermata** |
| [Twelve Data](https://twelvedata.com/pricing) | Alternativa | Il piano gratuito risulta limitato a 3 mercati; l'Europa sembra richiedere un piano a pagamento |

- [Borsa Italiana](https://www.borsaitaliana.it/varie/privacy/condizioni.en.htm) vieta nelle condizioni d'uso di scaricare contenuti con programmi automatici: **esclusa**.
- Per i BTP non è stata ancora trovata una fonte automatica, gratuita e autorizzata.
- Il fornitore si sceglie all'inizio della Fase 4, provando le chiavi gratuite su ISIN di esempio.
