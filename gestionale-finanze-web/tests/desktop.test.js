import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const { createHandler } = createRequire(import.meta.url)('../desktop/handler.cjs');
const calls = [];
const handler = createHandler({
  root: resolve('public'),
  fetchImpl: async (url) => { calls.push(url); if (url.includes('GIU')) throw new Error('offline'); return new Response('[]', { status: 200 }); },
});
const get = (url, method = 'GET') => handler({ url, method });

describe('programma desktop', () => {
  it('serve i file dell’interfaccia', async () => {
    const response = await get('app://finanze/icon.svg');
    expect([response.status, response.headers.get('content-type')]).toEqual([200, 'image/svg+xml']);
  });
  it('non esce dalla cartella dell’app', async () => {
    expect((await get('app://finanze/..%2Fpackage.json')).status).toBe(403);
    expect((await get('app://altro/icon.svg')).status).toBe(403);
  });
  it('inoltra solo ricerca e prezzi a eodhd.com', async () => {
    expect((await get('app://finanze/eodhd/api/search/IE00B4L5Y983?api_token=x&fmt=json')).status).toBe(200);
    expect(calls.at(-1)).toBe('https://eodhd.com/api/search/IE00B4L5Y983?api_token=x&fmt=json');
    const before = calls.length;
    for (const path of ['api/user', '%2F%2Fevil.example/api/eod/a', 'api/eod/../user']) {
      expect((await get(`app://finanze/eodhd/${path}`)).status).toBe(403);
    }
    expect((await get('app://finanze/eodhd/api/eod/A', 'POST')).status).toBe(403);
    expect(calls.length).toBe(before);
  });
  it('segnala la mancanza di rete', async () => {
    expect((await get('app://finanze/eodhd/api/eod/GIU.AS')).status).toBe(502);
  });
});
