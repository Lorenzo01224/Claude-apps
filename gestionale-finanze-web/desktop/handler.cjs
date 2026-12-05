/**
 * Risponde alle richieste dell'app desktop (app://finanze/...):
 * file dell'interfaccia, più l'inoltro delle sole richieste di prezzo a EODHD.
 */
const { readFile } = require('node:fs/promises');
const path = require('node:path');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8',
};

function createHandler({ root, fetchImpl }) {
  const reply = (status, body = '', type = 'text/plain') => new Response(body, { status, headers: { 'content-type': type } });

  return async (request) => {
    const url = new URL(request.url);
    if (url.host !== 'finanze' || request.method !== 'GET') return reply(403);

    if (url.pathname.startsWith('/eodhd/')) {
      const target = new URL(url.pathname.slice('/eodhd'.length) + url.search, 'https://eodhd.com');
      if (target.origin !== 'https://eodhd.com' || !/^\/api\/(search|eod)\//.test(target.pathname)) return reply(403);
      try {
        const response = await fetchImpl(target.href, { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(15000) });
        return reply(response.status, await response.text(), 'application/json');
      } catch {
        return reply(502);
      }
    }

    try {
      const name = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
      const file = path.join(root, name);
      if (!file.startsWith(root + path.sep)) return reply(403);
      return reply(200, await readFile(file), TYPES[path.extname(file)] ?? 'application/octet-stream');
    } catch {
      return reply(404);
    }
  };
}

module.exports = { createHandler };
