// Opens the home page and the unit list without a connection. The unit list
// registers it and fills its cache (offline.ts). It only steps in when the
// network fails or no longer has a file, so someone who is online never gets an
// old document.
//
// To remove it, delete this file and offline.ts, for example with a git revert.
// Browsers keep a worker whose file is gone, so it looks for the file itself each
// time a page loads, and deletes its cache and unregisters once the site no
// longer has it. If offline.ts stays behind, it finds no worker and keeps
// nothing. Someone who never comes back online still sees the kept page until it
// is older than LONGEST_MS.
//
// A sign-in page that a network puts in place of every file also counts as gone.
// That only costs the offline copy: the next visit to the list keeps a new one.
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
    // The page's own requests, such as those that fill the cache, want the
    // network's answer. What the browser loads for a page says what it is for
    !request.destination ||
    origin !== self.location.origin ||
    pathname.startsWith('/api/')
  )
    return;

  const isPage = request.mode === 'navigate';
  if (isPage) event.waitUntil(leaveIfRemoved());
  // The browser's own offline page reloads itself, which beats an empty page
  if (isPage && !PAGES.includes(pathname)) return;

  // Every page of the app starts from the same document
  const kept = () => (isPage ? findPage() : find(request));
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

const find = (request) =>
  caches.match(request, { cacheName: CACHE, ignoreVary: true });

// Only a page that is there and too old ends it. A page that is missing may
// still be on its way, and the next visit to the list brings it back.
async function findPage() {
  const page = await find('/');
  if (!page) return;
  if (Date.now() - Number(page.headers.get('kept-at')) < LONGEST_MS)
    return page;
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

// Unregisters even if the files cannot be deleted
const leave = () =>
  Promise.allSettled([caches.delete(CACHE), self.registration.unregister()]);
