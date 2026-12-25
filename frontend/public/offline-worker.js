// Opens the site without a connection. The unit list registers it and fills its
// cache (offline.ts). It only steps in when the network fails, so it can never
// serve an old version to someone who is online.
const CACHE = 'app-1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) =>
  event.waitUntil(self.clients.claim())
);

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (
    request.method !== 'GET' ||
    origin !== self.location.origin ||
    pathname.startsWith('/api/')
  )
    return;

  event.respondWith(
    fetch(request).catch(async (error) => {
      const cache = await caches.open(CACHE);
      // Every page of the app starts from the same document
      const kept = await cache.match(
        request.mode === 'navigate' ? '/' : request,
        { ignoreVary: true }
      );
      if (kept) return kept;
      throw error;
    })
  );
});
