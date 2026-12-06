// TaskSetu service worker: offline cache + push notifications
const CACHE = 'tasksetu-v3.0.0';
const ASSETS = ['./', './index.html', './app.js', './style.css', './firebase-config.js', './manifest.json',
  './icons/icon-192.png', './icons/icon-512.png', './icons/mark.png', './icons/favicon.png'];

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim()));
});
// Network first (always latest version), cache fallback when offline
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin) return;
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('./index.html'))));
});

// Push from Firebase Cloud Messaging (data message sent by Cloud Function)
self.addEventListener('push', e => {
  let p = {};
  try { p = e.data ? e.data.json() : {}; } catch (x) { p = { data: { body: e.data && e.data.text() } }; }
  const d = p.data || p.notification || p;
  const title = d.title || 'TaskSetu';
  const opts = {
    body: d.body || 'You have a new update', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png',
    tag: d.tag || undefined, renotify: !!d.tag, vibrate: [200, 100, 200], data: { url: d.url || './#/notes' }
  };
  e.waitUntil(Promise.all([
    self.registration.showNotification(title, opts),
    (d.unreadCount !== undefined && self.registration.setAppBadge)
      ? self.registration.setAppBadge(Number(d.unreadCount)) : Promise.resolve()
  ]));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) { if ('focus' in c) { c.navigate ? c.navigate(url).catch(() => { }) : null; return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
