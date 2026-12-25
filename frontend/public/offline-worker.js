// Opens the site without a connection. The unit list registers it and fills its
// cache (offline.ts). It only steps in when the network fails or no longer has a
// file, so someone who is online never gets an old document.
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

  // Every page of the app starts from the same document
  const isPage = request.mode === 'navigate';
  const kept = async () =>
    (await caches.open(CACHE)).match(isPage ? '/' : request, {
      ignoreVary: true,
    });

  event.respondWith(
    fetch(request).then(
      // A deploy removes the files that a document from before it asks for
      async (response) =>
        (!isPage && response.status === 404 && (await kept())) || response,
      async (error) => {
        const file = await kept();
        if (file) return file;
        throw error;
      }
    )
  );
});
