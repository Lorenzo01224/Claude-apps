/** Finestre di dialogo native (<dialog>): focus intrappolato ed Esc per chiudere. */
import { h, append } from './dom.js';
import { button } from './components.js';
import { showErrors } from './fields.js';
import { toast } from './toast.js';

export function openModal({ title, body, footer, size }) {
  const dialog = h('dialog', { class: `modal ${size ?? ''}`, 'aria-label': title });
  const close = () => { if (dialog.open) dialog.close(); dialog.remove(); };
  const content = h('div', { class: 'modal-body' });
  append(content, [body]);
  dialog.append(
    h('div', { class: 'modal-head' }, h('h2', {}, title),
      button('', { variant: 'ghost', iconName: 'close', title: 'Chiudi', onClick: close })),
    content);
  if (footer) dialog.append(h('div', { class: 'modal-foot' }, footer(close)));
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return { dialog, content, close };
}

/** Modulo in finestra. onSubmit può lanciare un ValidationError (errors per campo). */
export function formModal({ title, fields, submitLabel = 'Salva', onSubmit, extraAction, size }) {
  const form = h('form', { class: 'form', novalidate: true }, fields);
  let busy = false;
  const modal = openModal({ title, body: form, size });

  const submit = async (keepOpen) => {
    if (busy) return; // evita doppi salvataggi
    busy = true;
    try {
      showErrors(form, {});
      await onSubmit(form, { keepOpen });
      if (!keepOpen) modal.close();
    } catch (error) {
      if (error.errors) showErrors(form, error.errors);
      else { console.error(error); toast(`Operazione non riuscita: ${error.message}`, 'error'); }
    } finally {
      busy = false;
    }
  };

  form.addEventListener('submit', (e) => { e.preventDefault(); submit(false); });
  form.append(h('div', { class: 'form-actions wide' },
    extraAction && button(extraAction, { onClick: () => submit(true) }),
    h('span', { class: 'spacer' }),
    button('Annulla', { variant: 'ghost', onClick: modal.close }),
    button(submitLabel, { variant: 'primary', type: 'submit' })));
  form.querySelector('input:not([type=radio]):not([type=hidden]), select')?.focus();
  return { ...modal, form };
}

/** Richiesta di conferma. Se `requireText` è indicato, va digitato per abilitare il pulsante. */
export function confirmDialog({ title, message, confirmLabel = 'Conferma', danger = true, extra, requireText }) {
  return new Promise((resolve) => {
    let answered = false;
    const answer = (value, close) => { answered = true; close?.(); resolve(value); };
    const input = requireText && h('input', { type: 'text', class: 'confirm-input', autocomplete: 'off' });
    let confirmButton;
    const modal = openModal({
      title,
      size: 'narrow',
      body: [h('p', {}, message), extra, requireText && h('label', { class: 'field' }, `Per procedere scrivi ${requireText}`, input)],
      footer: (close) => {
        confirmButton = button(confirmLabel, {
          variant: danger ? 'danger' : 'primary', disabled: Boolean(requireText), onClick: () => answer(true, close),
        });
        return [button('Annulla', { variant: 'ghost', onClick: () => answer(false, close) }), confirmButton];
      },
    });
    input?.addEventListener('input', () => { confirmButton.disabled = input.value.trim().toUpperCase() !== requireText; });
    modal.dialog.addEventListener('close', () => { if (!answered) resolve(false); });
  });
}
