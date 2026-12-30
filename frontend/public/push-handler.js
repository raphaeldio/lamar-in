/* Diimpor oleh service worker buatan Workbox. */
self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(self.registration.showNotification(data.title || 'Lamarin', {
    body: data.body || '', icon: '/icon-192.png', badge: '/icon-192.png', lang: 'id', data: { url: data.url || '/' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data.url, self.location.origin).href;
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window' });
    if (open.length) {
      await open[0].focus();
      return open[0].navigate(url);
    }
    return self.clients.openWindow(url);
  })());
});
