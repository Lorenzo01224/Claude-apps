/**
 * Salvataggio di un file generato dall'app.
 * Un ambiente ospitante può sostituire il metodo definendo window.hostSaveFile.
 */
export async function saveFile(filename, content, mime) {
  if (typeof window.hostSaveFile === 'function') return window.hostSaveFile(filename, content);
  const url = URL.createObjectURL(new Blob([content], { type: `${mime};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}
