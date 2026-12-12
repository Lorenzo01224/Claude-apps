/**
 * Elenco dei moduli. Per aggiungere una funzione (es. Budget) si crea
 * src/modules/<nome>/index.js con { id, label, icon, render } e lo si registra qui.
 */
import dashboard from '../modules/dashboard/index.js';
import accounts from '../modules/accounts/index.js';
import transactions from '../modules/transactions/index.js';
import analysis from '../modules/analysis/index.js';
import budget from '../modules/budget/index.js';
import investments from '../modules/investments/index.js';
import settings from '../modules/settings/index.js';

export const MODULES = [dashboard, accounts, transactions, analysis, budget, investments, settings];
