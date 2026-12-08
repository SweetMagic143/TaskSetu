// TaskSetu v3.4.1 service worker: offline cache + lock-screen push + app badge
const CACHE = 'tasksetu-v3.4.1';
const ASSETS = [
  './', './index.html', './app.js', './style.css', './firebase-config.js', './manifest.json',
  './icons/icon-192.png', './icons/icon-512.png', './icons/mark.png', './icons/favicon.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network-first with HTTP 2xx guard so error pages are never cached
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then(r => {
        if (r && r.ok) {
          const c = r.clone();
          caches.open(CACHE).then(x => x.put(e.request, c)).catch(() => {});
        }
        return r;
      })
      .catch(() => caches.match(e.request).then(r => r || caches.match('./index.html')))
  );
});

// Push from Firebase Cloud Messaging (Cloudflare Worker data payloads + Console tests)
self.addEventListener('push', e => {
  let p = {};
  try { p = e.data ? e.data.json() : {}; } catch (x) { p = { data: { body: e.data ? e.data.text() : '' } }; }
  const d = { ...(p.notification || {}), ...(p.data || {}) };
  const title = d.title || p.title || 'TaskSetu';
  const iconUrl = new URL('icons/icon-192.png', self.registration.scope).href;
  const opts = {
    body: d.body || p.body || 'You have a new update',
    icon: iconUrl,
    badge: iconUrl,
    tag: d.tag || undefined,
    renotify: !!d.tag,
    vibrate: [200, 100, 200],
    data: { url: d.url || './#/notes' }
  };
  const jobs = [self.registration.showNotification(title, opts)];
  if (d.unreadCount !== undefined && d.unreadCount !== '') {
    const n = Number(d.unreadCount);
    const setBadge = self.navigator?.setAppBadge?.bind(self.navigator) || self.registration?.setAppBadge?.bind(self.registration);
    const clrBadge = self.navigator?.clearAppBadge?.bind(self.navigator) || self.registration?.clearAppBadge?.bind(self.registration);
    if (Number.isFinite(n) && setBadge) {
      jobs.push((n > 0 ? setBadge(n) : (clrBadge ? clrBadge() : Promise.resolve())).catch(() => {}));
    }
  }
  e.waitUntil(Promise.all(jobs));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const rel = (e.notification.data && e.notification.data.url) || './#/notes';
  const targetUrl = new URL(rel, self.registration.scope).href;
  const targetHash = new URL(targetUrl).hash || '#/notes';
  e.waitUntil((async () => {
    const inScope = c => c.url.startsWith(self.registration.scope) && 'focus' in c;
    // 1) an open TaskSetu window controlled by this worker: tell it which screen to show (no reload)
    const controlled = (await self.clients.matchAll({ type: 'window' })).filter(inScope);
    if (controlled.length) { controlled[0].postMessage({ type: 'TS_NAV', hash: targetHash }); return controlled[0].focus(); }
    // 2) an open but not-yet-controlled window: navigate it
    const any = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter(inScope);
    if (any.length) { try { if (any[0].navigate) await any[0].navigate(targetUrl); } catch (x) { } return any[0].focus(); }
    // 3) app closed: open it on the right screen
    return self.clients.openWindow(targetUrl);
  })());
});
