// Offline support: keeps a copy of the app on your phone so it opens with no signal.
// Bump VERSION whenever the app files change.
const VERSION = 'gym-v3.3';
const FILES = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './js/app.js', './js/store.js', './js/logic.js', './js/util.js', './js/ui.js', './js/workout.js', './js/library.js', './js/progress.js', './js/health.js', './js/seed.js', './js/config.js',
  './vendor/preact-htm.js', './vendor/supabase.js', './vendor/chart.js',
  './vendor/fonts/barlow-condensed-latin-600-normal.woff2', './vendor/fonts/barlow-condensed-latin-700-normal.woff2', './vendor/fonts/barlow-condensed-latin-800-normal.woff2',
  './icons/apple-touch-icon.png', './icons/icon-192.png',
];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// Network first (so updates show up straight away), fall back to the saved copy when offline.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then((res) => { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); return res; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('./index.html')))
  );
});
