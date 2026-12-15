// Mijn mailtaken: service worker, alleen voor de ochtendmelding (geen offline-cache).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let m = {};
  try { m = event.data ? event.data.json() : {}; } catch (e) { m = { body: event.data ? event.data.text() : '' }; }
  const options = { body: m.body || '', icon: '/icon-192.png', badge: '/icon-192.png', data: { url: m.url || '/' } };
  if (m.tag) Object.assign(options, { tag: m.tag, renotify: true });
  event.waitUntil(self.registration.showNotification(m.title || 'Mijn mailtaken', options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    for (const c of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) {
      try { await c.focus(); return; } catch (e) {}
    }
    return self.clients.openWindow('/');
  })());
});
