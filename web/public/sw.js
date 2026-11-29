// Service worker ARTIS PMA : garde l'application elle-même (HTML, JS, CSS) disponible
// pendant une coupure réseau. Les réponses de l'API ne sont JAMAIS mises en cache :
// aucune donnée de santé n'est stockée sur les postes.
const CACHE = 'artis-shell-v2';

// À l'installation : la page ET les fichiers JS/CSS qu'elle référence (sinon page blanche hors ligne)
self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    const html = await (await fetch('/index.html', { cache: 'no-store' })).text();
    const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
    await c.addAll(['/', '/index.html', '/manifest.webmanifest', '/icon.svg', ...assets]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return; // réseau uniquement
  if (e.request.mode === 'navigate') {
    // Page : réseau d'abord, copie en cache si coupure
    e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put('/index.html', copy)); return r; }).catch(() => caches.match('/index.html')));
    return;
  }
  if (url.pathname.startsWith('/assets/')) {
    // Fichiers versionnés (nom unique à chaque version) : cache d'abord
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; })));
  }
});
