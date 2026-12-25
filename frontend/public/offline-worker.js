// Opens the home page and the unit list without a connection. The unit list
// registers it and fills its cache (offline.ts). It only steps in when the
// network fails or no longer has a file, so someone who is online never gets an
// old document.
//
// To remove it, delete this file, for example with a git revert. Browsers keep
// a worker whose file is gone, so it looks for the file itself each time a page
// loads, and deletes its cache and unregisters once the site no longer has it.
// Someone who never comes back online gets rid of it after LONGEST_MS.
const CACHE = 'app-1';
const LONGEST_MS = 14 * 24 * 60 * 60 * 1000;
const PAGES = ['/', '/list'];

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

  const isPage = request.mode === 'navigate';
  if (isPage) event.waitUntil(leaveIfRemoved());
  // The browser's own offline page reloads itself, which beats an empty page
  if (isPage && !PAGES.includes(pathname)) return;

  // Every page of the app starts from the same document
  const kept = () => findKept(isPage ? '/' : request);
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

async function findKept(request) {
  const cache = await caches.open(CACHE);
  const page = await cache.match('/');
  const age = Date.now() - Number(page?.headers.get('kept-at'));
  if (page && age < LONGEST_MS)
    return cache.match(request, { ignoreVary: true });
  await leave();
}

async function leaveIfRemoved() {
  const file = await fetch(self.location.href, {
    method: 'HEAD',
    cache: 'no-store',
  }).catch(() => undefined);
  if (!file) return;
  const isScript = file.headers.get('content-type')?.includes('javascript');
  if (file.status === 404 || (file.ok && !isScript)) await leave();
}

async function leave() {
  await caches.delete(CACHE);
  await self.registration.unregister();
}
