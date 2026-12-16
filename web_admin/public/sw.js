// SmartFlow Portal Service Worker (PWA)
// Qoida: /api so'rovlari, Socket.IO va OpenStreetMap xarita plitkalari hech qachon keshlanmaydi!

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // API, WebSocket va OpenStreetMap plitkalari faqat tarmoqdan olinadi
  if (
    event.request.method !== 'GET' ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/socket.io/') ||
    /tile\.openstreetmap\.org$/i.test(url.hostname)
  ) {
    return;
  }
  event.respondWith(fetch(event.request));
});

