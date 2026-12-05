// Service worker: rende l'app disponibile offline. Generato da vite.config.js.
const CACHE = 'finanze-070669a4ba8e';
const FILES = ["./","./index.html","./assets/inter-latin-wght-normal-Dx4kXJAl.woff2","./assets/inter-latin-ext-wght-normal-DO1Apj_S.woff2","./assets/index-D8FoilTP.js","./manifest.webmanifest","./icon.svg","./icon-192.png","./icon-512.png"];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE)
    .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('finanze-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // le quotazioni non vanno mai in cache
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/eodhd/')) return;
  if (request.mode === 'navigate') {
    // prima la rete, così gli aggiornamenti si vedono subito; senza rete si usa la copia locale
    event.respondWith(fetch(request).catch(() => caches.match('./index.html')));
    return;
  }
  event.respondWith(caches.match(request, { ignoreVary: true }).then((hit) => hit || fetch(request)));
});
