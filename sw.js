/* Révision — service worker
   Stratégie : réseau d'abord (on voit toujours la dernière version), cache en repli (hors ligne).
   Les requêtes de vérification de mise à jour (?_=…) ne sont jamais mises en cache.
   Les photos (Wikimedia) : cache d'abord, gardées d'une version à l'autre.
   À CHAQUE NOUVELLE VERSION : changer VERSION ici ET APP_VERSION dans index.html. */
const VERSION = '0.3.1';
const CACHE = 'revbac-' + VERSION;
const FONTS = 'revbac-fonts', PHOTOS = 'revbac-photos', PHOTOS_MAX = 240;
const PRECACHE = ['./', 'index.html', 'manifest.webmanifest', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png',
  'icon-maskable-512.png', 'glass-kit.js', 'glass-kit-loader.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => Promise.all(PRECACHE.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {}))))
    .then(() => self.skipWaiting()));
});

/* on ne touche qu'aux caches de cette app (revbac-…) : les autres apps du même domaine gardent les leurs */
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.indexOf('revbac-') === 0 && k !== CACHE && k !== FONTS && k !== PHOTOS).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('message', e => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

async function trim(name, max) {
  const c = await caches.open(name), keys = await c.keys();
  for (let i = 0; i < keys.length - max; i++) await c.delete(keys[i]);
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  /* polices Google : cache d'abord, rafraîchi en arrière-plan */
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(FONTS).then(async c => {
      const hit = await c.match(req);
      const net = fetch(req).then(r => { if (r && (r.ok || r.type === 'opaque')) c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }
  /* photos : cache d'abord (elles ne changent pas), sinon réseau puis mise en cache */
  if (url.hostname === 'upload.wikimedia.org') {
    e.respondWith(caches.open(PHOTOS).then(async c => {
      const hit = await c.match(req.url);
      if (hit) return hit;
      const r = await fetch(req);
      if (r && (r.ok || r.type === 'opaque')) { c.put(req.url, r.clone()).then(() => trim(PHOTOS, PHOTOS_MAX)).catch(() => {}); }
      return r;
    }));
    return;
  }
  if (url.origin !== location.origin) return;

  /* vérification de mise à jour : toujours le réseau, jamais le cache */
  if (url.searchParams.has('_')) { e.respondWith(fetch(req, { cache: 'no-store' })); return; }

  e.respondWith(
    fetch(req, { cache: 'no-cache' }).then(r => {
      if (r && r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return r;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(hit => hit || (req.mode === 'navigate' ? caches.match('index.html') : undefined)))
  );
});
