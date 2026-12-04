# Roadmap

Ogni versione finisce con: test superati, prova manuale, documentazione aggiornata, commit e tag. Non ci sono date: si passa avanti quando la versione funziona.

## Verso la prima versione funzionante

| Versione | Contenuto | Come si verifica | Cosa si impara |
|---|---|---|---|
| 0.0.1 | Struttura, ambiente Python, database con migrazioni, finestra vuota, prima prova con PyInstaller | Si avvia, crea il database, l'eseguibile di prova parte | Moduli, ambienti virtuali |
| 0.0.2 | Conti e categorie | Creare, modificare, archiviare; i dati restano dopo il riavvio | Classi, SQL di base |
| 0.0.3 | Movimenti manuali e tabella con filtri | Saldo calcolato uguale a quello fatto a mano | Funzioni, test |
| 0.0.4 | Importazione CSV/XLSX generica con anteprima e annullamento | File inventati con formati diversi | Lettura di file |
| 0.0.5 | Profili Fineco e Trade Republic, duplicati, verifica saldo | Export reali (solo in locale): saldo uguale a quello della banca; reimportare non crea doppioni | JSON, casi limite |
| **0.1.0** | Dashboard (liquidità, entrate, uscite, netto, saldi), trasferimenti manuali, backup | Uso reale per un periodo di prova | |

## Dopo la 0.1.0

| Versione | Contenuto | Fase |
|---|---|---|
| 0.2.0 | Suggerimento dei trasferimenti, regole di categorizzazione | 2 |
| 0.3.0 | Grafici completi, andamento della liquidità, confronto tra periodi | 3 |
| 0.4.0 | Strumenti con ISIN, acquisti, vendite, posizioni; prova dei fornitori di prezzi | 4 |
| 0.5.0 | Dividendi, cedole, BTP e obbligazioni, commissioni, tasse | 4 |
| 0.6.0 | Prezzi online (facoltativi) e manuali, valore di mercato, patrimonio, rendimenti | 4 |
| 0.7.0 | Ripristino guidato, report, esportazione dei dati | 5 |
| 0.8.0 | Test estesi e ottimizzazione | 5 |
| 0.9.0 | Eseguibile e installazione, prova su un PC senza Python | 6 |
| 1.0.0 | Prima versione stabile completa | 6 |

Le correzioni di errori aumentano l'ultima cifra (per esempio 0.2.1).

Rispetto alle fasi iniziali, la proposta anticipa tre cose: una dashboard essenziale e il backup nella 0.1.0, e una prova dell'eseguibile nella 0.0.1.

## Decisioni approvate (4 dicembre 2026)

1. Architettura a strati e struttura delle cartelle.
2. Regole di calcolo (SPECIFICHE.md, sezione 3).
3. Niente Pandas nella 0.1.0; Matplotlib per i grafici.
4. Dati in `%LOCALAPPDATA%`, database non cifrato.
5. Solo conti in EUR nella 0.1.0.
6. Codice nella cartella `personal-finance-manager` del repository `Claude-apps`.
7. Prezzi dei titoli anche da servizi online.

## Stato della 0.0.1

Completata il 4 dicembre 2026 e verificata su Windows: installazione, 9 test, avvio ed eseguibile di prova. Tag `pfm-v0.0.1`.

## Stato della 0.0.2

Completata il 4 dicembre 2026. Su Windows: 56 test superati, eseguibile creato e avviato, prova manuale di inserimento di un conto. Tag `pfm-v0.0.2`. Il saldo mostrato è quello iniziale: il calcolo con i movimenti arriva nella 0.0.3.
