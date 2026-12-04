# Specifiche

## 1. Obiettivo della prima versione funzionante (0.1.0)

1. Creare conti (illimitati) con saldo iniziale e data del saldo.
2. Importare movimenti da CSV e da Excel (.xlsx), con configurazione manuale delle colonne e modelli riutilizzabili.
3. Importazione pronta per Fineco e Trade Republic, con classificazione automatica di tipo e categoria da controllare (0.0.3).
4. Aggiungere, modificare ed eliminare movimenti a mano.
5. Categorie predefinite e personalizzate.
6. Segnare i trasferimenti tra i propri conti.
7. Dashboard con saldo, entrate e uscite.
8. Backup manuale e backup automatico prima degli aggiornamenti del database.

**Fuori dalla 0.1.0:** posizioni in titoli, valore di mercato, rendimenti, budget, più valute, regole di categorizzazione definite dall'utente.

## 2. Obiettivi successivi

Investimenti (azioni, ETF, obbligazioni, BTP identificati tramite ISIN), acquisti, vendite, dividendi, cedole, commissioni, tasse, patrimonio complessivo, andamento storico, report.

## 3. Regole di calcolo

Queste regole decidono se i numeri sono giusti. Approvate il 4 dicembre 2026.

### Tipi di movimento

Ogni movimento ha un **tipo**, indipendente dalla categoria.

| Tipo | Esempio | Cambia il saldo | Conta in entrate/uscite |
|---|---|---|---|
| Entrata | stipendio | sì | entrate |
| Uscita | spesa al supermercato, imposta di bollo | sì | uscite |
| Trasferimento | bonifico tra due propri conti | sì | no |
| Investimento | acquisto o vendita di un ETF, rimborso di un BTP | sì | no |
| Rendimento | dividendo, cedola, interessi | sì | mostrato a parte |
| Rettifica | correzione di un saldo | sì | no |

- Un **rimborso** di una spesa è un movimento di tipo Uscita con importo positivo: riduce le uscite invece di gonfiare le entrate.
- Il segno dell'importo indica solo se il denaro entra (+) o esce (-) dal conto.

### Saldo

`saldo = saldo iniziale + somma dei movimenti contabilizzati dalla data del saldo iniziale in poi`

- Il saldo iniziale è quello **all'inizio** della giornata indicata.
- In importazione si può escludere tutto ciò che precede una data: scrivendo il saldo attuale, il saldo di partenza è `saldo attuale - somma dei movimenti importati`.
- I movimenti precedenti si possono importare: contano nelle statistiche ma non nel saldo. Il programma lo segnala.
- I movimenti in attesa (non ancora contabilizzati) nella 0.1.0 non vengono importati.
- **Verifica saldo:** l'utente scrive il saldo mostrato dalla banca e il programma mostra la differenza. È il modo più semplice per scoprire righe mancanti o doppie.

### Liquidità e patrimonio

- **Liquidità** = somma dei saldi dei conti.
- **Patrimonio** = liquidità + valore dei titoli. Compare solo quando ci saranno gli investimenti. Fino ad allora un acquisto di titoli riduce la liquidità e la dashboard non lo chiama "patrimonio".

## 4. Interfaccia

Lingua italiana. Menu laterale fisso, contenuto a destra. Formati italiani (1.234,56 € e gg/mm/aaaa).

```
+----------------+--------------------------------------------------------+
| PFM            |  Dashboard         Periodo: [Questo mese v]  Conto: [Tutti v]
|                |                                                        |
| > Dashboard    |  +--------------+ +----------+ +----------+ +--------+ |
|   Movimenti    |  | Liquidità    | | Entrate  | | Uscite   | | Netto  | |
|   Conti        |  | 0,00 €       | | 0,00 €   | | 0,00 €   | | 0,00 € | |
|   Importa      |  +--------------+ +----------+ +----------+ +--------+ |
|   Categorie    |                                                        |
|   Impostazioni |  Entrate e uscite (12 mesi)    Uscite per categoria    |
|                |  [ grafico a barre ]           [ barre orizzontali ]   |
|                |                                                        |
|                |  Saldi per conto               Ultimi movimenti        |
| [+ Movimento]  |  Da controllare: N senza categoria                     |
+----------------+--------------------------------------------------------+
```

(Gli zeri sono segnaposto.)

| Schermata | Funzioni |
|---|---|
| Dashboard | Quattro numeri principali, due grafici, saldi, ultimi movimenti. Un clic su un numero apre i movimenti che lo compongono |
| Movimenti | Tabella con ricerca e filtri (periodo, conto, categoria, tipo); modifica, selezione multipla per assegnare la categoria, collegamento dei trasferimenti |
| Conti | Elenco, saldo, creazione, archiviazione, verifica saldo |
| Importa | Procedura in 4 passi: file e conto, colonne, anteprima, conferma. Cronologia con annullamento |
| Categorie | Albero a due livelli, personalizzabile |
| Impostazioni | Cartella dati, backup, ripristino (dalla 0.7) |

Facilità d'uso:

- Al primo avvio: crea un conto, poi importa un file o aggiungi un movimento.
- Nessun dato viene scritto senza anteprima.
- Scorciatoia Ctrl+N per un nuovo movimento.
- Eliminazioni con conferma e recuperabili.
- Entrate e uscite distinte anche dal segno, non solo dal colore.

## 5. Requisiti non funzionali

- Windows 10/11 a 64 bit.
- Tabella fluida con almeno 50.000 movimenti (obiettivo da verificare con un test).
- Nessuna connessione di rete, salvo l'aggiornamento facoltativo dei prezzi (sezione 6).
- Importazione "tutto o niente": se qualcosa fallisce, il database resta com'era.

## 6. Prezzi dei titoli da servizi online (dalla 0.6.0)

- Funzione **spenta finché l'utente non la attiva**.
- Si inviano solo i codici degli strumenti (ISIN o simbolo). Mai quantità, importi, conti o movimenti. Il fornitore può comunque capire quali strumenti interessano all'utente.
- Prezzi di chiusura giornalieri: non servono quotazioni in tempo reale.
- Ogni prezzo mostra data e fonte. Senza rete o senza copertura resta l'ultimo prezzo noto.
- Inserimento manuale e da file restano sempre disponibili e un prezzo manuale non viene sovrascritto.
- Nessun piano a pagamento obbligatorio. L'eventuale chiave personale del servizio resta sul PC, fuori dal database e da Git.
- Niente estrazione automatica da siti che la vietano.
