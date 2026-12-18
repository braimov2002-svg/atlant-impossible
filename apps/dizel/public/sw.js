// Keeps only the app's own shell (page, script, styles, pictures) so the icon
// opens quickly. Data (/api) always comes from the server: the app is online-only.
const CACHE = 'ymm-shell-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  const save = (key, res) => {
    if (res.ok) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(key, copy));
    }
    return res;
  };
  // Built scripts and styles carry the version in their name: a saved copy is always right.
  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(caches.match(e.request).then((hit) => hit ?? fetch(e.request).then((res) => save(e.request, res))));
    return;
  }
  // The page, icons and pictures: the network first, so a new version shows at once; the saved copy when offline.
  const key = e.request.mode === 'navigate' ? '/' : e.request;
  e.respondWith(fetch(e.request).then((res) => save(key, res)).catch(() => caches.match(key)));
});
