# Finanze: gestionale finanziario personale

Applicazione web che funziona nel tuo browser: nessun server remoto, nessun account obbligatorio, nessun abbonamento, nessun servizio di intelligenza artificiale. I dati restano sul tuo PC (IndexedDB).

## Conti negli investimenti e PAC

- **Piattaforma**: si sceglie tra i conti inseriti (o "Altro…"). Registrare un investimento non cambia il saldo del conto.
- **PAC mensile** (pulsante calendario, solo per gli strumenti con ISIN): importo, commissioni e prossima data. Alla scadenza l'app propone la rata, che va controllata e confermata. Nulla è registrato da solo.

## Budget e analisi delle spese (1.5.0)

- **Budget**: nuova pagina con un tetto mensile per categoria. Barra di avanzamento, quanto resta, avviso "a rischio" se al ritmo attuale lo supererai.
- **Previsione di fine mese**: speso finora + spese ricorrenti non ancora addebitate + altre spese proiettate al ritmo del mese, bilanciato con la media dei mesi precedenti.
- **Regole di categorizzazione** (Impostazioni): "se la descrizione contiene X, la categoria è Y". Valgono per le importazioni dalla banca e si possono applicare ai movimenti già registrati.
- **Analisi**: tasso di risparmio (totale e mese per mese), "Dove spendi di più" per beneficiario, spese ricorrenti e abbonamenti riconosciuti dalla descrizione (con costo mensile e annuo), confronto di ogni categoria con la media dei 6 mesi precedenti.
- Budget e regole stanno nelle impostazioni dell'archivio: nessuna migrazione, inclusi nel backup; i backup precedenti restano validi.

## Importare i movimenti dalla banca

In **Movimenti → Importa da banca** scegli il file esportato, così com'è:

- **Fineco**: lista movimenti in Excel (`.xlsx`);
- **Trade Republic**: esportazione operazioni (`.csv`).

Prima di salvare compare un riepilogo: basta premere **Importa**, le scelte sono già fatte. Il controllo riga per riga è facoltativo. Le regole usate:

- **I saldi non cambiano**: restano quelli che inserisci tu. Il saldo finale scritto nel file Fineco è mostrato solo come confronto.
- **Possibili doppioni**: stessa data (o data valuta) e stesso importo di un movimento che hai già, oppure lo stesso bonifico visto dall'altro conto entro 5 giorni. Si propone di tenere il tuo; puoi sostituirlo o tenerli entrambi.
- **Stesso file due volte**: le righe già importate vengono saltate (Trade Republic usa il proprio codice operazione, Fineco un'impronta di data, importo e descrizione).
- **Bonifici tra i tuoi conti**: se l'ordinante o il beneficiario è l'intestatario (il nome è letto dal file Fineco o scritto da te), diventano trasferimenti, esclusi dalle statistiche. L'altro conto si ricava dal bonifico già importato dall'altra banca o dall'IBAN; se è un conto che non hai nel programma resta comunque un trasferimento, verso il conto **Altri conti a mio nome** creato in automatico (saldo 0, correggibile a mano); prelievi e versamenti di contanti vanno sul conto **Contanti**, creato se manca. Così i soldi spostati tra i tuoi conti non gonfiano entrate e uscite (1.5.1). Per Trade Republic il nome dell'intestatario è obbligatorio, perché il file non lo contiene. Annullando l'importazione, i conti creati in automatico spariscono se non li usa nient'altro e non ne hai cambiato il saldo.
- **Titoli** (acquisti, vendite, cedole, dividendi, rimborsi a scadenza): vanno in **Investimenti → Operazioni su titoli importate**, separate dalla liquidità e dalle statistiche. Non cambiano il valore degli investimenti che aggiorni a mano, quindi nulla viene contato due volte. Un BTP scaduto risulta "Chiuso" con il suo risultato (rimborso + cedole − acquisto, al netto di commissioni e imposte).
- **Categorie**: proposte dalla categoria della banca (Moneymap di Fineco) o dal tipo di operazione; si possono cambiare nell'anteprima. "Interessi", "Imposte e commissioni" (costi della banca e del broker: bolli, spese, ritenute) e "Tasse e tributi" (pagamenti alla pubblica amministrazione) vengono create se mancano.
- **Canone Fineco**: il canone mensile e lo sconto che lo azzera nello stesso mese non vengono importati, perché si annullano.

Ogni importazione si può annullare da **Impostazioni → Importazioni dalla banca**: i movimenti eventualmente sostituiti tornano al loro posto. Le importazioni sono incluse nel backup.

## Programma per Windows

Fai doppio clic su `Finanze-Setup-1.5.2.exe`: installa l'app per il tuo utente (senza permessi di amministratore), crea il collegamento sul desktop e nel menu Start. Non serve Node.js. Il file non è firmato digitalmente: se Windows mostra "PC protetto", scegli **Ulteriori informazioni → Esegui comunque** solo se il file è quello che hai ricevuto o creato tu.

- I dati stanno in `%APPDATA%\Finanze`. La disinstallazione non li cancella.
- Dati separati dalla versione nel browser: per spostarli usa esporta/importa backup.
- Le quotazioni automatiche funzionano inserendo la chiave EODHD nelle Impostazioni.
- Gli aggiornamenti non sono automatici: chiudi l'app ed esegui il nuovo file di installazione.

Per ricrearlo dai sorgenti: `npm ci` e poi `npm run desktop` (risultato in `dist-desktop/`; il file di installazione richiede NSIS, `makensis`, nel PATH).

## Avvio su Windows

### Metodo consigliato

1. Installa **Node.js LTS** (almeno 20.19) da https://nodejs.org lasciando le opzioni predefinite.
2. Estrai lo zip in una cartella stabile, per esempio `C:\Finanze`.
3. Fai doppio clic su **`avvia.bat`**. La prima volta serve internet per scaricare i componenti; poi funziona offline.
4. Si apre il browser su **http://localhost:5173**. Lascia aperta la finestra nera mentre lavori.

Gli stessi passaggi da PowerShell o Prompt dei comandi:

```bat
cd C:\Finanze
npm ci
npm run build
npm run preview
```

Se PowerShell rifiuta `npm` per le "execution policy", usa il Prompt dei comandi (`cmd`).

Da Chrome o Edge puoi anche **installare l'app** (icona "Installa" nella barra degli indirizzi). Dopo la prima apertura, l'app installata si apre anche senza la finestra nera, grazie alla copia offline.

### Senza installare nulla

Apri con doppio clic **`finanze.html`** (nella cartella principale dello zip). È l'intera applicazione in un file. Comodo per provarla; per l'uso quotidiano è preferibile il metodo sopra, perché il comportamento dell'archivio per i file locali dipende dal browser.

## Dove sono i dati (importante)

I dati appartengono a **quel browser e a quell'indirizzo**. Quindi:

- `http://localhost:5173`, `finanze.html` aperto dal disco e un eventuale sito online hanno **archivi separati**;
- Chrome ed Edge non condividono i dati, e nemmeno due profili diversi;
- la navigazione in incognito li cancella alla chiusura;
- "Cancella dati di navigazione / dati dei siti" **elimina anche le tue finanze**.

**Fai un backup regolare:** Impostazioni → *Esporta backup*. Conserva il file `.json` in un posto sicuro (contiene i tuoi dati in chiaro, non cifrati).

Per spostare i dati: esporta di là, poi *Importa JSON* di qua. L'importazione controlla il file e chiede conferma prima di **sostituire** tutto.

## Come si usa

1. **Conti**: aggiungi ogni conto con il saldo attuale. Quando il saldo cambia usa *Aggiorna saldo*.
2. **Movimenti**: *Nuova operazione* (oppure tasto **N**): entrata, uscita o trasferimento.
3. **Dashboard**: patrimonio, riepilogo del mese, grafici, ultime operazioni. Il punto interrogativo accanto a ogni riquadro spiega cosa mostra e come è calcolato.
4. **Analisi**: filtri per periodo, conto e categoria; confronto tra due mesi.
5. **Investimenti**: capitale investito e valore attuale, aggiornati a mano.
6. **Impostazioni**: categorie, tema, backup, CSV, ripristino, eliminazione.

Gli importi si scrivono come `1.234,56`; è accettato anche `1234.56`. Le date sono `GG/MM/AAAA`.

### Regole di calcolo

- Il **saldo** di un conto parte dall'ultimo che hai dichiarato (quello con la data più recente) e si aggiorna con entrate, uscite, trasferimenti e operazioni su titoli importate dalla banca (acquisti, vendite, cedole) registrati **dopo** quella rilevazione (dalla 1.5.2) (non con quelli datati nel futuro). Con "Aggiorna saldo" lo riallinei all'estratto conto: i movimenti precedenti restano compresi nel nuovo saldo.
- I **trasferimenti** non sono né entrate né uscite.
- **Patrimonio** = saldi dei conti + valore attuale degli investimenti.
- Registrare un investimento non crea una spesa. Se il conto di un broker comprende anche i titoli, inserisci come saldo solo la liquidità, per non contarli due volte.
- La **variazione %** è "n.d." quando il valore di partenza è zero.
- Il grafico del **patrimonio nel tempo** compare con rilevazioni in almeno due date. Un conto o investimento conta dalla sua prima rilevazione: aggiungerne uno nuovo appare quindi come un aumento.
- Gli importi sono calcolati in centesimi interi, senza errori di arrotondamento.

### Eliminazioni

- **Conto**: sparisce il suo storico saldi. I movimenti collegati restano (conto indicato come "eliminato"), a meno che tu scelga di cancellarli.
- **Categoria usata**: devi indicare dove spostare i movimenti.
- **Ripristina predefiniti**: ripristina preferenze e categorie iniziali; non tocca conti, movimenti e investimenti.

## Quotazioni automatiche (facoltative)

1. Registrati su https://eodhd.com (piano gratuito) e copia la tua chiave.
2. **Impostazioni → Quotazioni automatiche**: incolla la chiave.
3. **Investimenti → Aggiungi ETF con ISIN**: cerca l'ISIN, scegli la borsa dove hai comprato, inserisci quote, prezzo, data e commissioni.

- Funzionano **solo** avviando l'app con `avvia.bat` (o `npm run preview` / `dev`): il server locale inoltra le richieste a eodhd.com. Non funzionano in `finanze.html`, nell'Artifact o su hosting statico.
- Prezzi di **chiusura giornaliera**, non in tempo reale. Scaricati all'apertura, al massimo una volta al giorno per simbolo; *Aggiorna prezzi* forza una nuova richiesta.
- Piano gratuito: 20 richieste al giorno e circa un anno di storico (condizioni del fornitore, possono cambiare). Anche la ricerca ISIN consuma richieste.
- Solo quotazioni in euro. Vendite, frazionamenti e dividendi non sono gestiti.
- Capitale investito = quote × prezzo di acquisto + commissioni.
- Al fornitore arrivano ISIN o simbolo, chiave e indirizzo IP; mai quote o importi. La chiave resta nel browser, non cifrata, e non è inclusa nei backup.
- Se il servizio non risponde puoi inserire un prezzo a mano.

## Sviluppo

| Comando | Cosa fa |
|---|---|
| `npm run dev` | avvia in sviluppo, con ricarica automatica |
| `npm test` | esegue i test su calcoli, regole e backup |
| `npm run build` | crea `dist/` (sito statico) e `dist-single/finanze.html` |
| `npm run preview` | serve la versione compilata |

`dev` e `preview` usano la stessa porta (5173) e quindi **gli stessi dati**: esporta un backup prima di fare esperimenti.

### Struttura

```
src/
  core/      calcoli, importi, date, validazione, CSV (senza DOM né database)
  data/      IndexedDB, repository (unico punto di scrittura), backup
  ui/        componenti, moduli, finestre, grafici, icone
  modules/   dashboard, accounts, transactions, analysis, investments, settings
  app/       registro dei moduli, tema, download
  styles/    colori (chiaro/scuro), layout, componenti
tests/       test automatici
public/      icone e manifest
```

### Aggiungere un modulo (es. Budget)

1. Crea `src/modules/budget/index.js` che esporta `{ id, label, icon, render(container, ctx) }`.
2. Registralo in `src/app/registry.js`.
3. Se serve una nuova tabella: aggiungila a `STORES`, aumenta `DB_VERSION` e aggiungi in `src/data/db.js` una migrazione che crea solo la tabella nuova.
4. Aggiorna `repository.js` e `backup.js` (e `SCHEMA_VERSION`, mantenendo leggibili i backup precedenti).

## Aggiornare l'applicazione

1. **Esporta un backup.**
2. Chiudi la finestra di `avvia.bat`.
3. Sostituisci i file del progetto con la nuova versione, nella stessa cartella, ed elimina `dist` (e `node_modules` se è cambiato `package.json`).
4. Riavvia con `avvia.bat`. Se vedi ancora la vecchia versione, ricarica con Ctrl+F5.

I dati non stanno nella cartella del progetto, quindi sostituire i file non li cancella.

## Pubblicare online (facoltativo)

Carica il **contenuto** di `dist/` su un qualsiasi hosting statico con HTTPS. Viene pubblicata solo l'applicazione, non i tuoi dati. Con HTTPS è installabile anche sullo smartphone, che avrà un archivio suo (nessuna sincronizzazione).

## Privacy

Nessun CDN e nessuna statistica d'uso. L'unica connessione esterna è quella facoltativa a EODHD, attiva solo se inserisci una chiave. La build include una *Content Security Policy* che fa bloccare al browser le connessioni verso altri siti. Chi ha accesso al tuo profilo di Windows e al browser può leggere i dati: l'app non ha password.

## Proprietà e licenze

Il codice di questo progetto è tuo: puoi usarlo, modificarlo e distribuirlo. Le librerie incluse mantengono le loro licenze open source (vedi `public/licenze.txt`).
