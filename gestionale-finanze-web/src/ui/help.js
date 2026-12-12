/** Spiegazioni in parole semplici dei numeri mostrati nei riquadri (icona "?"). */
const LIQUIDITY = 'La somma dei saldi dei tuoi conti, ognuno all\'ultima data in cui l\'hai aggiornato. Entrate e uscite registrate non cambiano i saldi: li aggiorni tu con "Aggiorna saldo".';

export const HELP = {
  'Patrimonio complessivo': 'Quanto possiedi in tutto: saldi dei conti più valore attuale degli investimenti. I movimenti, anche quelli importati dalla banca, non lo cambiano.',
  'Liquidità nei conti': LIQUIDITY,
  'Liquidità totale': LIQUIDITY,
  Investimenti: 'Il valore attuale degli investimenti della sezione Investimenti (inserito a mano o calcolato dalle quotazioni). Le operazioni su titoli importate dalla banca non sono comprese, per non contarle due volte.',
  Entrate: 'Il totale dei soldi entrati nel periodo: stipendio, bonifici ricevuti, rimborsi, interessi. Non comprende i trasferimenti tra i tuoi conti, né cedole e dividendi (stanno negli Investimenti).',
  Uscite: 'Il totale delle spese nel periodo. Non comprende i trasferimenti tra i tuoi conti né gli acquisti di titoli, che sono investimenti e non spese.',
  Differenza: 'Entrate meno uscite. Se è positiva hai messo da parte dei soldi; se è negativa hai speso più di quanto è entrato.',
  'Variazione uscite': 'Di quanto sono cambiate le uscite rispetto al mese precedente, in percentuale. "n.d." quando il mese precedente non ha uscite.',
  'Categoria con maggiore spesa': 'La categoria in cui hai speso di più nel periodo scelto e la sua quota sul totale delle uscite.',
  'Mese con maggiore spesa': 'Il mese del periodo scelto con le uscite più alte.',
  'Saldo dichiarato': 'L\'ultimo saldo che hai scritto per questo conto. Per cambiarlo usa "Aggiorna saldo": i movimenti non lo modificano.',
  'Capitale investito': 'Quanto hai messo negli investimenti: prezzo pagato più commissioni, oppure il capitale che hai inserito a mano.',
  'Valore attuale': 'Quanto valgono oggi gli investimenti: all\'ultimo prezzo di chiusura disponibile oppure all\'ultimo valore inserito a mano.',
  'Guadagno / perdita': 'Valore attuale meno capitale investito. Cedole e dividendi incassati non sono compresi.',
  Rendimento: 'Il guadagno o la perdita in percentuale sul capitale investito. "n.d." se il capitale è zero.',
};
