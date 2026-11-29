// Service Worker des Gebetsbuchs: hält die App-Dateien vor, damit sie auch bei schlechtem Netz startet.
// Daten (Supabase) laufen immer direkt über das Netz.
// Nach Änderungen an den App-Dateien die Versionsnummer erhöhen.
const CACHE = 'gebetsbuch-v1';
const ASSETS = ['./', './index.html', './app.js', './config.js', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  // Nur eigene alte Caches löschen – der Projektplan auf derselben Adresse hat seine eigenen.
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('gebetsbuch-') && k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return res; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
