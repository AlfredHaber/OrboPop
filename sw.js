// Lets the app open without internet. Always tries the newest version first.
const CACHE = 'app-v13';
const FILES = ['./', 'index.html', 'style.css', 'config.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  ...['app', 'recipe', 'util', 'sim', 'creatures', 'machines', 'shape', 'scene', 'beads', 'video', 'synth', 'noises', 'sound', 'packs', 'clips', 'cutter', 'mp4', 'export'].map((f) => `js/${f}.js`),
  ...['pump', 'strokes', 'valve', 'exhaust', 'strike', 'clunk', 'clank', 'punch', 'snap', 'squeeze', 'stop'].map((f) => `audio/${f}.wav`)];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
