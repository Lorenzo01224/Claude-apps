import { duePlans } from './modules/investments/plan.js';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/layout.css';
import './styles/components.css';

import { createAdapter } from './data/db.js';
import { createRepository } from './data/repository.js';
import { MODULES } from './app/registry.js';
import { applyTheme, onSystemThemeChange, resolveTheme } from './app/theme.js';
import { h, replace } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { button, notice } from './ui/components.js';
import { destroyCharts } from './ui/charts.js';
import { toast } from './ui/toast.js';
import { openTransactionForm } from './modules/transactions/form.js';
import { APP_NAME } from './core/constants.js';
import { refreshPrices } from './app/refreshPrices.js';

const root = document.getElementById('app');

async function start() {
  const repo = createRepository(await createAdapter(), { onExternalChange: () => toast('Dati aggiornati da un\'altra scheda') });
  await repo.init();
  navigator.storage?.persist?.().catch(() => {});

  const main = h('main', { class: 'main', id: 'main' });
  const nav = h('nav', { class: 'nav', 'aria-label': 'Sezioni' });
  const themeButton = h('button', { class: 'theme-toggle', type: 'button' });

  const ctx = {
    repo,
    get state() { return repo.state; },
    params: [],
    navigate(path) { location.hash = path; },
    refresh: () => render(),
    newTransaction: (defaults) => openTransactionForm(ctx, { defaults }),
  };

  function route() {
    const [id, ...params] = location.hash.slice(1).split('~');
    const module = MODULES.find((m) => m.id === id) ?? MODULES[0];
    return { module, params };
  }

  let lastPath = null;
  function render() {
    const { module, params } = route();
    ctx.params = params;
    applyTheme(repo.state.settings.theme);
    const dark = resolveTheme(repo.state.settings.theme) === 'dark';
    replace(themeButton, icon(dark ? 'sun' : 'moon'), h('span', {}, dark ? 'Tema chiaro' : 'Tema scuro'));
    replace(nav, MODULES.map((m) => h('a', {
      href: `#${m.id}`, class: m === module ? 'active' : '', 'aria-current': m === module ? 'page' : false,
    }, icon(m.icon), h('span', {}, m.label))));

    const path = location.hash;
    const scroll = path === lastPath ? window.scrollY : 0;
    destroyCharts();
    const view = h('div', { class: `view${path === lastPath ? '' : ' enter'}` });
    if (!repo.persistent) {
      view.append(notice('Questo browser blocca l\'archivio locale: i dati andranno persi alla chiusura. Esporta un backup oppure avvia l\'app come descritto nel README.', 'warning'));
    }
    replace(main, view);
    try {
      module.render(view, ctx);
    } catch (error) {
      console.error(error);
      view.append(notice(`Errore nella visualizzazione: ${error.message}`, 'warning'));
    }
    document.title = `${module.label} · ${APP_NAME}`;
    lastPath = path;
    window.scrollTo(0, scroll);
  }

  themeButton.addEventListener('click', () => {
    repo.saveSettings({ theme: resolveTheme(repo.state.settings.theme) === 'dark' ? 'light' : 'dark' });
  });

  replace(root,
    h('aside', { class: 'sidebar' },
      h('div', { class: 'brand' }, h('span', { class: 'brand-mark' }, '€'), h('span', {}, APP_NAME)),
      button('Nuova operazione', { variant: 'primary', iconName: 'plus', class: 'btn btn-primary quick', title: 'Nuova operazione (tasto N)', onClick: () => ctx.newTransaction() }),
      nav,
      h('div', { class: 'sidebar-foot' }, themeButton,
        h('p', {}, icon('shield', 14), 'Dati salvati solo su questo dispositivo'))),
    main);

  repo.subscribe(render);
  window.addEventListener('hashchange', render);
  onSystemThemeChange(() => repo.state.settings.theme === 'system' && render());
  document.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'n' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest('input,textarea,select,dialog') || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    ctx.newTransaction();
  });
  render();
  refreshPrices(repo).then(({ error }) => {
    if (error) toast(`Prezzi non aggiornati. ${error}`, 'error');
    else if (duePlans(repo.state).length) toast('Hai una rata del PAC da registrare in Investimenti.');
  });

  if (import.meta.env.PROD && import.meta.env.MODE !== 'single' && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker?.register('./sw.js').catch(() => {});
  }
}

start().catch((error) => {
  console.error(error);
  replace(root, h('div', { class: 'fatal' }, h('h1', {}, 'Impossibile avviare l\'applicazione'), h('p', {}, error.message)));
});
