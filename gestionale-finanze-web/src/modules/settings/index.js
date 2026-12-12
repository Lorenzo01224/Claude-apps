import { h, mount } from '../../ui/dom.js';
import { button, pageHeader, card, dot } from '../../ui/components.js';
import { field, textInput, select } from '../../ui/fields.js';
import { formModal, confirmDialog } from '../../ui/modal.js';
import { toast } from '../../ui/toast.js';
import { saveFile } from '../../app/download.js';
import { createBackup, parseBackup } from '../../data/backup.js';
import { transactionsToCSV } from '../../core/csv.js';
import { APP_VERSION, COLORS } from '../../core/constants.js';
import { todayISO, formatDate } from '../../core/dates.js';
import { swatches } from '../accounts/pickers.js';
import { importHistory } from '../transactions/import.js';
import { ruleMatches, ruleChanges } from '../../core/insights.js';

function categoryForm(ctx, type, category) {
  formModal({
    title: category ? 'Modifica categoria' : `Nuova categoria di ${type === 'income' ? 'entrata' : 'uscita'}`,
    size: 'narrow',
    fields: [
      field('Nome', textInput('name', category?.name ?? '', { maxlength: 60 }), { name: 'name', wide: true }),
      h('div', { class: 'field wide' }, h('span', { class: 'label' }, 'Colore'), swatches('color', category?.color ?? COLORS[0])),
    ],
    async onSubmit(form) {
      await ctx.repo.saveCategory({ id: category?.id, type, name: form.elements.name.value, color: form.elements.color.value });
      toast('Categoria salvata');
    },
  });
}

async function removeCategory(ctx, category) {
  const used = ctx.state.transactions.filter((t) => t.categoryId === category.id).length;
  const others = ctx.state.categories.filter((c) => c.type === category.type && c.id !== category.id);
  if (used && !others.length) return toast('Crea prima un\'altra categoria dove spostare i movimenti.', 'error');
  const target = used ? select('replacement', others.map((c) => ({ value: c.id, label: c.name })), others[0].id) : null;
  const ok = await confirmDialog({
    title: `Eliminare "${category.name}"?`,
    message: used ? `${used} movimenti usano questa categoria e verranno spostati.` : 'La categoria non è usata da alcun movimento.',
    extra: target && field('Sposta i movimenti in', target),
    confirmLabel: 'Elimina',
  });
  if (!ok) return;
  await ctx.repo.deleteCategory(category.id, target?.value);
  toast('Categoria eliminata');
}

function categoryList(ctx, type, title) {
  const list = ctx.state.categories.filter((c) => c.type === type).sort((a, b) => a.name.localeCompare(b.name, 'it'));
  return h('div', {},
    h('div', { class: 'card-head' }, h('h3', {}, title),
      button('Aggiungi', { iconName: 'plus', small: true, 'aria-label': `Aggiungi categoria: ${title}`, onClick: () => categoryForm(ctx, type) })),
    h('ul', { class: 'rows' }, list.map((c) => h('li', {},
      h('span', { class: 'tag' }, dot(c.color), c.name),
      h('span', {},
        button('', { variant: 'ghost', iconName: 'pencil', small: true, title: `Modifica ${c.name}`, onClick: () => categoryForm(ctx, type, c) }),
        button('', { variant: 'ghost', iconName: 'trash', small: true, title: `Elimina ${c.name}`, onClick: () => removeCategory(ctx, c) }))))));
}

function ruleForm(ctx, rule) {
  const { categories } = ctx.state;
  const options = [
    ...categories.filter((c) => c.type === 'expense').sort((a, b) => a.name.localeCompare(b.name, 'it')).map((c) => ({ value: c.id, label: `Uscita · ${c.name}` })),
    ...categories.filter((c) => c.type === 'income').sort((a, b) => a.name.localeCompare(b.name, 'it')).map((c) => ({ value: c.id, label: `Entrata · ${c.name}` })),
  ];
  formModal({
    title: rule ? 'Modifica regola' : 'Nuova regola',
    size: 'narrow',
    fields: [
      field('Se la descrizione contiene', textInput('text', rule?.text ?? '', { maxlength: 100, placeholder: 'es. ESSELUNGA' }), { name: 'text', wide: true, hint: 'Maiuscole e minuscole non contano.' }),
      field('Allora la categoria è', select('categoryId', options, rule?.categoryId ?? options[0]?.value), { name: 'categoryId', wide: true }),
    ],
    async onSubmit(form) {
      const id = await ctx.repo.saveRule({ id: rule?.id, text: form.elements.text.value, categoryId: form.elements.categoryId.value });
      const saved = ctx.state.settings.rules.find((r) => r.id === id);
      const pending = ruleChanges(ctx.state.transactions, [saved], ctx.state.categories).length;
      if (!pending) return toast('Regola salvata');
      const ok = await confirmDialog({
        title: 'Applicare la regola ai movimenti già registrati?',
        message: `${pending} movimenti contengono "${saved.text}" ma hanno un'altra categoria. Vuoi spostarli in "${ctx.state.categories.find((c) => c.id === saved.categoryId)?.name}"?`,
        confirmLabel: 'Sposta', danger: false,
      });
      if (ok) toast(`Regola salvata: ${await ctx.repo.applyRules([id])} movimenti aggiornati`);
      else toast('Regola salvata: varrà per le prossime importazioni');
    },
  });
}

async function applyAllRules(ctx) {
  const { transactions, settings, categories } = ctx.state;
  const pending = ruleChanges(transactions, settings.rules, categories).length;
  if (!pending) return toast('Tutti i movimenti rispettano già le regole.');
  const ok = await confirmDialog({
    title: 'Applicare le regole?',
    message: `${pending} movimenti cambieranno categoria in base alle regole. Gli importi non cambiano.`,
    confirmLabel: 'Applica', danger: false,
  });
  if (ok) toast(`${await ctx.repo.applyRules()} movimenti aggiornati`);
}

function rulesCard(ctx) {
  const { settings, transactions, categories } = ctx.state;
  const name = (id) => categories.find((c) => c.id === id);
  return card('Regole di categorizzazione',
    h('div', { class: 'card-head' },
      h('p', { class: 'muted' }, 'Esempio: se la descrizione contiene "ESSELUNGA", la categoria è Alimentari. Valgono per le nuove importazioni dalla banca.'),
      h('span', { class: 'button-row' },
        settings.rules.length > 0 && button('Applica ai movimenti esistenti', { iconName: 'wand', small: true, onClick: () => applyAllRules(ctx) }),
        button('Aggiungi', { iconName: 'plus', small: true, 'aria-label': 'Aggiungi regola', onClick: () => ruleForm(ctx) }))),
    settings.rules.length
      ? h('ul', { class: 'rows' }, settings.rules.map((r) => h('li', {},
        h('span', {}, h('span', { class: 'rule-text' }, r.text), ' → ',
          h('span', { class: 'tag' }, dot(name(r.categoryId)?.color ?? '#64748b'), name(r.categoryId)?.name ?? '?'),
          h('span', { class: 'muted' }, ` · ${ruleMatches(transactions, r, categories)} movimenti`)),
        h('span', {},
          button('', { variant: 'ghost', iconName: 'pencil', small: true, title: `Modifica la regola ${r.text}`, onClick: () => ruleForm(ctx, r) }),
          button('', { variant: 'ghost', iconName: 'trash', small: true, title: `Elimina la regola ${r.text}`, onClick: async () => { await ctx.repo.deleteRule(r.id); toast('Regola eliminata'); } })))))
      : h('p', { class: 'hint' }, 'Nessuna regola. Aggiungine una per non dover correggere a mano le categorie dopo ogni importazione.'));
}

async function exportBackup(ctx) {
  try {
    const stamp = new Date().toISOString();
    const state = { ...ctx.state, settings: { ...ctx.state.settings, lastBackupAt: todayISO() } };
    await saveFile(`finanze-backup-${todayISO()}.json`, JSON.stringify(createBackup(state, stamp), null, 2), 'application/json');
    await ctx.repo.saveSettings({ lastBackupAt: todayISO() });
    toast('Backup esportato');
  } catch (error) {
    toast(`Esportazione non completata: ${error.message}`, 'error');
  }
}

async function exportCSV(ctx) {
  try {
    await saveFile(`finanze-movimenti-${todayISO()}.csv`, transactionsToCSV(ctx.state), 'text/csv');
    toast('CSV esportato');
  } catch (error) {
    toast(`Esportazione non completata: ${error.message}`, 'error');
  }
}

async function importBackup(ctx, file) {
  if (file.size > 100 * 1024 * 1024) return toast('File troppo grande per essere un backup.', 'error');
  const result = parseBackup((await file.text()).replace(/^﻿/, ''));
  if (!result.ok) return toast(`Importazione annullata. ${result.error}`, 'error');
  const s = result.summary;
  const ok = await confirmDialog({
    title: 'Sostituire i dati attuali?',
    message: `Il backup${s.exportedAt ? ` del ${formatDate(s.exportedAt.slice(0, 10))}` : ''} contiene ${s.accounts} conti, ${s.transactions} movimenti, ${s.investments} investimenti e ${s.categories} categorie. Tutti i dati presenti ora saranno sovrascritti.`,
    confirmLabel: 'Sovrascrivi e importa',
  });
  if (!ok) return;
  try {
    await ctx.repo.replaceAll(result.data);
    toast('Backup importato');
  } catch (error) {
    toast(`Importazione non riuscita, dati invariati: ${error.message}`, 'error');
  }
}

async function restoreDefaults(ctx) {
  const ok = await confirmDialog({
    title: 'Ripristinare le impostazioni predefinite?',
    message: 'Preferenze e categorie predefinite mancanti verranno ripristinate. Conti, movimenti, investimenti e categorie personalizzate restano.',
    confirmLabel: 'Ripristina', danger: false,
  });
  if (!ok) return;
  await ctx.repo.restoreDefaults();
  toast('Impostazioni ripristinate');
}

async function wipe(ctx) {
  const first = await confirmDialog({
    title: 'Eliminare tutti i dati?',
    message: 'Conti, movimenti, investimenti e categorie saranno cancellati da questo dispositivo. Esporta prima un backup.',
    confirmLabel: 'Continua',
  });
  if (!first) return;
  const second = await confirmDialog({
    title: 'Conferma definitiva',
    message: 'L\'operazione non può essere annullata.',
    requireText: 'ELIMINA',
    confirmLabel: 'Elimina tutto',
  });
  if (!second) return;
  await ctx.repo.wipe();
  toast('Tutti i dati sono stati eliminati');
}

function render(container, ctx) {
  const { settings, accounts } = ctx.state;
  const save = (patch) => ctx.repo.saveSettings(patch);
  const file = h('input', {
    type: 'file', accept: '.json,application/json', class: 'sr-only', id: 'import-file', tabindex: -1,
    onChange: async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) await importBackup(ctx, f); },
  });
  const action = (title, text, control) => h('li', {}, h('div', {}, h('strong', {}, title), h('p', { class: 'muted' }, text)), control);

  mount(container, 
    pageHeader('Impostazioni', `Versione ${APP_VERSION}`),
    card('Preferenze', h('div', { class: 'filters' },
      field('Tema', select('theme', [{ value: 'system', label: 'Come il sistema' }, { value: 'light', label: 'Chiaro' }, { value: 'dark', label: 'Scuro' }],
        settings.theme, { onChange: (e) => save({ theme: e.target.value }) })),
      field('Conto predefinito per i movimenti', select('defaultAccountId',
        [{ value: '', label: 'Il primo in elenco' }, ...accounts.filter((a) => !a.archived).map((a) => ({ value: a.id, label: a.name }))],
        settings.defaultAccountId, { onChange: (e) => save({ defaultAccountId: e.target.value }) })),
      field('Operazioni recenti in Dashboard', select('recentCount', ['5', '6', '7', '8', '9', '10'],
        String(settings.recentCount), { onChange: (e) => save({ recentCount: Number(e.target.value) }) }))),
    h('p', { class: 'hint' }, 'Valuta: euro (€), formato italiano, date GG/MM/AAAA.')),
    card('Quotazioni automatiche (facoltative)',
      h('p', { class: 'muted' }, 'Chiave del tuo account gratuito EODHD. Resta in questo browser e non viene inclusa nei backup. Al servizio arrivano ISIN o simbolo e la chiave, mai quantità o importi.'),
      h('div', { class: 'filters' },
        field('Chiave EODHD', textInput('apiKey', settings.apiKey, {
          type: 'password', maxlength: 100,
          onChange: async (e) => { await save({ apiKey: e.target.value.trim() }); toast('Chiave salvata'); },
        })))),
    card('Importazioni dalla banca',
      h('div', { class: 'filters' },
        field('Il tuo nome (intestatario dei conti)', textInput('holderName', settings.holderName, {
          maxlength: 200, placeholder: 'es. Mario Rossi',
          onChange: async (e) => { await save({ holderName: e.target.value.trim() }); toast('Nome salvato'); },
        }), { hint: 'Serve a riconoscere i bonifici tra i tuoi conti, che diventano trasferimenti.' })),
      importHistory(ctx)),
    card('Categorie', h('div', { class: 'grid grid-2 flush' },
      categoryList(ctx, 'expense', 'Uscite'), categoryList(ctx, 'income', 'Entrate'))),
    rulesCard(ctx),
    card('Backup e dati', h('ul', { class: 'rows actions-list' },
      action('Backup completo (JSON)', settings.lastBackupAt ? `Ultimo backup: ${formatDate(settings.lastBackupAt)}` : 'Non hai ancora esportato un backup.',
        button('Esporta backup', { variant: 'primary', iconName: 'download', onClick: () => exportBackup(ctx) })),
      action('Importa backup', 'Il file viene controllato; ti chiedo conferma prima di sovrascrivere.',
        h('span', {}, button('Importa JSON', { iconName: 'upload', onClick: () => file.click() }), file)),
      action('Esporta movimenti (CSV)', 'Per Excel o altri fogli di calcolo.',
        button('Esporta CSV', { iconName: 'download', onClick: () => exportCSV(ctx) })),
      action('Ripristina predefiniti', 'Preferenze e categorie iniziali, senza toccare i tuoi dati.',
        button('Ripristina', { iconName: 'restore', onClick: () => restoreDefaults(ctx) })),
      action('Elimina tutti i dati', 'Richiede una doppia conferma.',
        button('Elimina tutto', { variant: 'danger', iconName: 'trash', onClick: () => wipe(ctx) })))));
}

export default { id: 'impostazioni', label: 'Impostazioni', icon: 'settings', render };
