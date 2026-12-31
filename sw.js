/* tasmee service worker — shell cache + downloaded audio cache (offline mode). */
const CACHE = 'tasmee-v17-103';
const AUDIO = 'tas16-audio';
const PLATES = 'tas16-plates';   /* the printed mushaf pages he has opened, kept on the device */
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(SHELL.map((u) => fetch(new Request(u, { cache: 'reload' }))
        .then((r) => (r && r.ok ? c.put(u, r) : null)).catch(() => null))))
      .then(() => self.skipWaiting())
      /* if the install fails, drop the half-written cache of this version: the previous worker
         keeps serving and nothing is left behind that a later install could trip over */
      .catch((err) => caches.delete(CACHE).then(() => { throw err }))
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== AUDIO && k !== PLATES).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // the printed mushaf pages: kept once fetched, so a page he has opened opens instantly
  // next time and works with no network. Cache first, then network.
  if (url.hostname === 'raw.githubusercontent.com') {
    e.respondWith(
      caches.open(PLATES).then((c) => c.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res && (res.ok || res.type === 'opaque')) c.put(req, res.clone()).catch(() => {});
        return res;
      }).catch(() => hit)))
    );
    return;
  }

  // downloaded ayah audio (cross-origin, cached by the app's download manager)
  if (url.hostname === 'everyayah.com') {
    e.respondWith(
      caches.open(AUDIO).then((c) => c.match(req, { ignoreSearch: false })).then((hit) => {
        if (hit) return hit;
        return fetch(req).catch(() => new Response('', { status: 504 }));
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return; // never touch other cross-origin requests

  if (req.mode === 'navigate') {
    // network first: a new version is picked up as soon as it is online
    e.respondWith(
      fetch(new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' }))
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./index.html', copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match('./index.html').then((hit) => hit || caches.match('./')))
    );
    return;
  }

  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok && url.pathname.includes('/icons/')) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      }
      return res;
    }))
  );
});
