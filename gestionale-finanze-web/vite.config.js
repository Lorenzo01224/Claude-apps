import { defineConfig } from 'vite';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

/** Blocca a livello di browser qualsiasi connessione verso l'esterno. */
const CSP = {
  static: "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'",
  single: "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; object-src 'none'; base-uri 'none'; form-action 'none'",
};
const cspTag = (policy) => ({ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' });

/** Genera sw.js con l'elenco dei file da tenere disponibili offline. */
function offline() {
  return {
    name: 'offline',
    apply: 'build',
    transformIndexHtml: () => [cspTag(CSP.static)],
    generateBundle(_, bundle) {
      const publicFiles = ['manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
      const files = [...new Set(['./', './index.html', ...Object.keys(bundle).map((f) => `./${f}`), ...publicFiles.map((f) => `./${f}`)])];
      const hash = createHash('sha256').update(files.join('|'));
      for (const item of Object.values(bundle)) hash.update(item.code ?? item.source ?? '');
      for (const f of publicFiles) hash.update(readFileSync(new URL(`./public/${f}`, import.meta.url)));
      const template = readFileSync(new URL('./sw.template.js', import.meta.url), 'utf8');
      this.emitFile({
        type: 'asset', fileName: 'sw.js',
        source: template.replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(files)),
      });
    },
  };
}

/** Versione in un unico file HTML (apribile con doppio clic). */
function singleFile() {
  return {
    name: 'single-file',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const html = bundle['index.html'];
      let js = '';
      let css = '';
      for (const [name, item] of Object.entries(bundle)) {
        if (item.type === 'chunk') js += item.code;
        else if (name.endsWith('.css')) css += item.source;
        if (name !== 'index.html') delete bundle[name];
      }
      html.source = String(html.source)
        .replace(/<script type="module"[^>]*><\/script>/g, '')
        .replace(/<link rel="(stylesheet|manifest|icon|modulepreload)"[^>]*>/g, '')
        .replace('<meta charset="UTF-8">', () => `<meta charset="UTF-8">\n  <meta http-equiv="Content-Security-Policy" content="${CSP.single}">`)
        .replace('</head>', () => `<style>${css}</style>\n</head>`)
        .replace('</body>', () => `<script type="module">${js.replace(/<\/script/gi, '<\\/script')}</script>\n</body>`);
      html.fileName = 'finanze.html';
    },
  };
}

export default defineConfig(({ mode }) => {
  const single = mode === 'single';
  // La porta è fissa: i dati di IndexedDB appartengono all'indirizzo (host + porta).
  // Inoltro verso il fornitore dei prezzi (usato solo se si inserisce una chiave).
  const proxy = {
    '/eodhd': {
      target: 'https://eodhd.com',
      changeOrigin: true,
      rewrite: (path) => path.replace(/^\/eodhd/, ''),
      configure: (p) => p.on('proxyReq', (req) => ['cookie', 'origin', 'referer'].forEach((h) => req.removeHeader(h))),
    },
  };
  const server = { host: 'localhost', port: 5173, strictPort: true, proxy };
  return {
    base: './',
    server,
    preview: server,
    plugins: [single ? singleFile() : offline()],
    publicDir: single ? false : 'public',
    build: {
      outDir: single ? 'dist-single' : 'dist',
      assetsInlineLimit: single ? 100_000_000 : 0,
      cssCodeSplit: false,
      modulePreload: { polyfill: false },
      chunkSizeWarningLimit: 900,
    },
    test: { include: ['tests/**/*.test.js'] },
  };
});
