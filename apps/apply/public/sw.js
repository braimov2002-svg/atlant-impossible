// Keeps only the app's own shell (page, scripts, styles, pictures), so that it opens
// at once. Everything personal (/api) always comes from the server and is never kept.
const CACHE = 'apply-shell-v1';
/** Files shared to the app from another one wait here until the documents page takes them. */
const SHARED = 'apply-shared';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== SHARED).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (e.request.method === 'POST' && url.pathname === '/share') return void e.respondWith(takeShared(e.request));
  if (e.request.method !== 'GET') return;
  const save = (key, res) => {
    if (res.ok) {
      const copy = res.clone();
      e.waitUntil(caches.open(CACHE).then((c) => c.put(key, copy)));
    }
    return res;
  };
  // Built files carry the version in their name: a saved copy is always right.
  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(caches.match(e.request).then((hit) => hit ?? fetch(e.request).then((res) => save(e.request, res))));
    return;
  }
  const page = e.request.mode === 'navigate';
  const key = page ? '/' : e.request;
  const saved = () => caches.match(key);
  const fresh = fetch(e.request).then((res) => save(key, res));
  e.waitUntil(fresh.catch(() => {}));
  // Icons and flags: the saved copy at once, renewed for the next time.
  if (!page) return void e.respondWith(saved().then((hit) => hit ?? fresh));
  // Pages: the network first, so a new version shows at once; the saved copy when offline,
  // or when a bad line has not answered in four seconds.
  const late = new Promise((go) => setTimeout(go, 4000)).then(saved).then((hit) => hit ?? fresh);
  e.respondWith(Promise.race([fresh, late]).catch(() => saved().then((hit) => hit ?? Response.error())));
});

async function takeShared(request) {
  const form = await request.formData();
  const box = await caches.open(SHARED);
  for (const old of await box.keys()) await box.delete(old);
  const files = form.getAll('files').filter((f) => f instanceof File && f.size);
  await Promise.all(files.map((f, i) => box.put(`/shared/${i}`, new Response(f, { headers: { 'content-type': f.type || 'application/octet-stream', 'x-name': encodeURIComponent(f.name) } }))));
  return Response.redirect('/docs?shared=1', 303);
}

// The push itself is empty (nothing personal passes through Google or Apple); what
// happened is asked from our own server.
self.addEventListener('push', (e) => {
  e.waitUntil(
    fetch('/api/notifications/latest', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((n) =>
        self.registration.showNotification(n?.title || 'Atlant Apply', {
          body: n?.body || 'Yangi xabar bor',
          icon: '/icon-192.png',
          badge: '/badge.png',
          tag: n?.id ? `n${n.id}` : 'n',
          data: { link: n?.link || '/notifications' },
        }),
      ),
  );
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const link = new URL(e.notification.data?.link ?? '/', location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (list) => {
      const open = list.find((c) => 'focus' in c);
      if (!open) return self.clients.openWindow(link);
      await open.focus();
      return 'navigate' in open ? open.navigate(link).catch(() => self.clients.openWindow(link)) : undefined;
    }),
  );
});
