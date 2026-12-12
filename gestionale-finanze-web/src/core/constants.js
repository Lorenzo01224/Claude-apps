export const APP_ID = 'finanze-personali';
export const APP_NAME = 'Finanze';
export const APP_VERSION = '1.5.1';
export const SCHEMA_VERSION = 3;

export const TX_TYPES = {
  income: { label: 'Entrata', plural: 'Entrate' },
  expense: { label: 'Uscita', plural: 'Uscite' },
  transfer: { label: 'Trasferimento', plural: 'Trasferimenti' },
};

export const ACCOUNT_TYPES = ['Conto corrente', 'Conto deposito', 'Conto postale',
  'Liquidità presso broker', 'Carta prepagata', 'Carta di credito', 'Contanti', 'Altro'];

export const INVESTMENT_TYPES = ['Azioni', 'ETF', 'Obbligazioni', 'Liquidità remunerata', 'Altro'];

export const ACCOUNT_ICONS = ['landmark', 'wallet', 'banknote', 'credit-card', 'piggy-bank', 'mail', 'smartphone', 'coins'];

/** Ordine fisso, verificato per la distinguibilità dei colori adiacenti. */
export const COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647', '#64748b'];

const cat = (id, name, type, color) => ({ id, name, type, color });
export const DEFAULT_CATEGORIES = [
  cat('inc-stipendio', 'Stipendio', 'income', '#008a17'),
  cat('inc-extra', 'Lavoro extra', 'income', '#00b894'),
  cat('inc-regali', 'Regali', 'income', '#ee7fac'),
  cat('inc-rimborsi', 'Rimborsi', 'income', '#257de0'),
  cat('inc-interessi', 'Interessi', 'income', '#6a4ce2'),
  cat('inc-altro', 'Altre entrate', 'income', '#64748b'),
  cat('exp-alimentari', 'Alimentari', 'expense', '#f47230'),
  cat('exp-trasporti', 'Trasporti', 'expense', '#257de0'),
  cat('exp-tecnologia', 'Tecnologia', 'expense', '#6a4ce2'),
  cat('exp-abbonamenti', 'Abbonamenti', 'expense', '#ee7fac'),
  cat('exp-salute', 'Salute', 'expense', '#00b894'),
  cat('exp-svago', 'Svago', 'expense', '#f2a600'),
  cat('exp-casa', 'Casa', 'expense', '#008a17'),
  cat('exp-ristoranti', 'Ristoranti', 'expense', '#ec4647'),
  cat('exp-imposte', 'Imposte e commissioni', 'expense', '#f2a600'),
  cat('exp-tasse', 'Tasse e tributi', 'expense', '#6a4ce2'),
  cat('exp-altro', 'Altre spese', 'expense', '#64748b'),
];

export const DEFAULT_SETTINGS = {
  id: 'app',
  theme: 'system',
  defaultAccountId: '',
  recentCount: 8,
  lastBackupAt: '',
  apiKey: '',
  holderName: '', // intestatario dei conti, per riconoscere i bonifici tra i propri conti
  ibanAccounts: {}, // IBAN -> conto, imparati durante le importazioni
  budgets: {}, // categoria di uscita -> tetto mensile in centesimi (1.5.0)
  rules: [], // regole di categorizzazione [{ id, text, categoryId }] (1.5.0)
};

/** Operazioni su titoli importate dalle banche (separate dai movimenti di denaro). */
export const INVESTMENT_OPS = {
  buy: 'Acquisto', sell: 'Vendita', dividend: 'Dividendo', coupon: 'Cedola',
  maturity: 'Rimborso a scadenza', corporate: 'Operazione sul titolo',
};
export const ASSET_CLASSES = { stock: 'Azioni', etf: 'ETF', bond: 'Obbligazioni', other: 'Altro', '': '' };
export const IMPORT_SOURCES = { fineco: 'Fineco', 'trade-republic': 'Trade Republic' };

/**
 * Conti creati dall'importazione quando un bonifico tra conti tuoi arriva da (o va verso)
 * un conto che non hai inserito: così resta un trasferimento e non gonfia entrate e uscite.
 * Saldo iniziale 0: lo puoi correggere a mano come per gli altri conti.
 */
export const AUTO_ACCOUNTS = {
  '@altri-conti': { name: 'Altri conti a mio nome', bank: 'Varie', type: 'Altro',
    description: 'Creato dall\'importazione: raccoglie i bonifici da e verso tuoi conti che non sono nel programma.' },
  '@contanti': { name: 'Contanti', bank: 'Contanti', type: 'Contanti',
    description: 'Creato dall\'importazione: prelievi e versamenti di contanti.' },
};
