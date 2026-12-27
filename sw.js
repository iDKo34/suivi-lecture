// Les fichiers de l'appli viennent du réseau quand il répond vite, sinon du téléphone.
const SHELL = 'lecture-shell-v30';
const COVERS = 'lecture-covers-v1';
const FILES = ['./', 'index.html', 'styles.css', 'manifest.webmanifest', 'js/app.js', 'js/logic.js', 'js/bilan.js', 'js/mur.js', 'js/catalog.js', 'js/series.js',
  'js/api.js', 'js/bnf.js', 'js/sorties.js', 'js/couv.js', 'js/synopsis.js', 'js/verif.js', 'js/scan.js', 'js/store.js', 'js/native.js', 'js/version.js', 'js/teinte.js', 'js/photo.js', 'js/kobo.js', 'fonts/figtree.woff2', 'fonts/figtree-ext.woff2',
  'fonts/barlow-condensed.woff2', 'fonts/barlow-condensed-ext.woff2', 'vendor/zxing.min.js', 'vendor/sql-wasm.js', 'vendor/sql-wasm.wasm', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-180.png'];
const MAX_COVERS = 400;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  // Ne touche qu'aux caches de cette appli : l'adresse est partagée avec les autres pages du compte.
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('lecture-') && ![SHELL, COVERS].includes(k)).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function shell(req) {
  const cache = await caches.open(SHELL);
  const net = fetch(req, { cache: 'no-cache' }).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; });
  net.catch(() => {});
  const saved = await cache.match(req, { ignoreSearch: true });
  if (!saved) return net;
  const late = new Promise((ok) => { setTimeout(() => ok(saved), 2500); });
  return Promise.race([net.then((r) => (r.ok ? r : saved)).catch(() => saved), late]);
}
async function cover(req) {
  const cache = await caches.open(COVERS);
  const saved = await cache.match(req);
  if (saved) return saved;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') {
    await cache.put(req, res.clone()).catch(() => {});
    const keys = await cache.keys();
    if (keys.length > MAX_COVERS) await cache.delete(keys[0]);
  }
  return res;
}
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.searchParams.has('verif')) return; // recherche de mise à jour : toujours le réseau
  if (url.origin === self.location.origin) e.respondWith(shell(e.request));
  else if (e.request.destination === 'image') e.respondWith(cover(e.request));
});
