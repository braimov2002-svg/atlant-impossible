// Keeps only the app's own shell (page, scripts, styles, pictures), so that it opens
// at once. Everything personal (/api) always comes from the server and is never kept.
const CACHE = 'apply-shell-v1';
/** Files shared to the app from another one wait here until the documents page takes them. */
const SHARED = 'apply-shared';

self.addEventListener('install', (e) => {
  self.skipWaiting();
  // The page that is open now was loaded without us: kept here, the app opens without internet from the second time on.
  e.waitUntil(fetch('/').then(keepPage).catch(() => {}));
});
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
  // no-store: the app asks whether there is a new version (hasNewVersion), which a saved copy cannot know.
  if (e.request.method !== 'GET' || e.request.cache === 'no-store') return;
  const save = (key, res) => {
    if (res.ok) {
      const copy = res.clone();
      e.waitUntil(caches.open(CACHE).then((c) => c.put(key, copy)));
    }
    return res;
  };
  // Built files carry the version in their name: a saved copy is always right.
  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(caches.match(e.request).then((hit) => hit ?? fetch(e.request).then((res) => (isPage(res) ? new Response(null, { status: 404 }) : save(e.request, res)))));
    return;
  }
  const page = e.request.mode === 'navigate';
  const key = page ? '/' : e.request;
  const saved = () => caches.match(key);
  const fresh = fetch(e.request).then((res) => {
    if (!page) return save(key, res);
    // Too many requests today, or the server is ill: the app says so in the person's language, an error page does not.
    if (res.status === 429 || res.status >= 500) return saved().then((hit) => hit ?? res);
    e.waitUntil(keepPage(res.clone()).catch(() => {}));
    return res;
  });
  e.waitUntil(fresh.catch(() => {}));
  // Icons and flags: the saved copy at once, renewed for the next time.
  if (!page) return void e.respondWith(saved().then((hit) => hit ?? fresh));
  // Pages: the network first, so a new version shows at once; the saved copy when offline,
  // or when a bad line has not answered in four seconds.
  const late = new Promise((go) => setTimeout(go, 4000)).then(saved).then((hit) => hit ?? fresh);
  e.respondWith(Promise.race([fresh, late]).catch(() => saved().then((hit) => hit ?? Response.error())));
});

/** A script or style the server does not have (it is of another version) is answered with the page: never to be kept in its place. */
const isPage = (res) => (res.headers.get('content-type') ?? '').startsWith('text/html');

/**
 * Keeps a page only together with the scripts and styles it names: what opens without internet
 * has to fit together. Then those of the version before go, or the phone would fill up with every update.
 */
async function keepPage(res) {
  if (!res.ok || !isPage(res)) return;
  const box = await caches.open(CACHE);
  const had = (await box.keys()).map((r) => new URL(r.url).pathname);
  const html = await res.clone().text();
  const need = [...new Set(html.match(/\/(assets\/[^"]+|theme\.js)/g))];
  if (!need.length) return; // not ours: the wifi of a school or a hotel wants something first
  const files = await Promise.all(need.filter((n) => !had.includes(n)).map(async (n) => [n, await fetch(n)]));
  if (files.some(([, f]) => !f.ok || isPage(f))) return; // the server is between two versions: next time
  const before = await (await box.match('/'))?.text();
  for (const [n, f] of [...files, ['/', res]]) await box.put(n, f);
  if (html !== before) for (const p of had) if (p.startsWith('/assets/') && !need.includes(p)) await box.delete(p);
}

async function takeShared(request) {
  const form = await request.formData();
  const box = await caches.open(SHARED);
  for (const old of await box.keys()) await box.delete(old);
  const files = form.getAll('files').filter((f) => f instanceof File && f.size);
  await Promise.all(files.map((f, i) => box.put(`/shared/${i}`, new Response(f, { headers: { 'content-type': f.type || 'application/octet-stream', 'x-name': encodeURIComponent(f.name) } }))));
  return Response.redirect('/docs?shared=1', 303);
}

// The push itself is empty (nothing personal passes through Google or Apple); what
// happened is asked from our own server. Without an answer we only know the language of the device.
const NEWS = { uz: 'Yangi xabar bor', ru: 'Есть новое уведомление', en: 'There is something new' };
self.addEventListener('push', (e) => {
  e.waitUntil(
    fetch('/api/notifications/latest', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((n) =>
        self.registration.showNotification(n?.title || 'ApplyFuture', {
          body: n?.id ? n.body : (NEWS[navigator.language.slice(0, 2)] ?? NEWS.en),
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
