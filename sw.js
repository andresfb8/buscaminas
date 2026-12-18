/* Service worker de Buscaminas: cachea el shell para jugar sin conexión (se registra en HTTPS o localhost).
   Usa rutas relativas a su propio ámbito para funcionar igual en la raíz que en /buscaminas/. */
const CACHE = 'buscaminas-v10';
const SCOPE = self.registration.scope;
const INDEX_URL = new URL('./index.html', SCOPE).href;
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/styles.css',
  './assets/engine.js',
  './assets/app.js',
  './assets/firebase-config.js',
  './assets/account.js',
  './assets/vendor/mqtt.min.js',
  './assets/vendor/qrcode.js',
  './assets/fonts/bricolage-latin.woff2',
  './assets/fonts/onest-latin.woff2',
  './assets/icons/favicon.svg',
  './assets/icons/favicon-64.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/apple-touch-icon.png',
  './assets/screenshots/phone.png',
  './assets/screenshots/daily.png',
  './assets/screenshots/wide.png',
].map((p) => new URL(p, SCOPE).href);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return; // nunca cachear API
  const scopePath = new URL(SCOPE).pathname;
  if (!url.pathname.startsWith(scopePath)) return;

  if (req.mode === 'navigate') {
    // Red primero (para recibir siempre la última versión) y, si no hay conexión, el shell cacheado.
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(INDEX_URL, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(INDEX_URL).then((cached) => cached || caches.match(new URL('./', SCOPE).href)))
    );
    return;
  }

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }))
  );
});
