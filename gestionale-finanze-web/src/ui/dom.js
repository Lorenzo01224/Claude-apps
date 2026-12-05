/** Creazione di elementi DOM. I testi passano sempre da textContent: nessun HTML da dati utente. */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === false || value === null || value === undefined) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'class') el.className = value;
    else if (key === 'style') el.style.cssText = value;
    else if (key === 'value') el.value = value;
    else if (key === 'checked' || key === 'selected' || key === 'disabled') el[key] = Boolean(value);
    else el.setAttribute(key, value === true ? '' : value);
  }
  append(el, children);
  // il valore di una select va impostato dopo aver aggiunto le opzioni
  if (tag === 'select' && attrs?.value !== undefined) el.value = attrs.value;
  return el;
}

export function append(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false || child === '') continue;
    el.append(child instanceof Node ? child : String(child));
  }
  return el;
}

export const replace = (el, ...children) => append((el.replaceChildren(), el), children);

/** Come element.append, ma ignora false/null (utile per i contenuti condizionali). */
export const mount = (el, ...children) => append(el, children);
