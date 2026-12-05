const query = matchMedia('(prefers-color-scheme: dark)');

export function resolveTheme(preference) {
  return preference === 'dark' || preference === 'light' ? preference : query.matches ? 'dark' : 'light';
}

export function applyTheme(preference) {
  const theme = resolveTheme(preference);
  const changed = document.documentElement.dataset.theme !== theme;
  document.documentElement.dataset.theme = theme;
  return changed;
}

export const onSystemThemeChange = (fn) => query.addEventListener('change', fn);
