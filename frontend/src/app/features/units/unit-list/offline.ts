const CACHE = 'app-1';
const WORKER = '/offline-worker.js';

// How the build names its files: with a hash of their content
const FILE_NAMES =
  /(?:main|polyfills|styles|chunk)-[A-Z0-9]{8}\.(?:js|css)|media\/[\w.-]+\.(?:woff2|ttf)(?:\?[\w.=-]+)?/g;
const HASH = /-[A-Z0-9]{8}\..*/;

function filesIn(text: string) {
  const names = text.match(FILE_NAMES) ?? [];
  // Browsers never use a font's .ttf when its .woff2 is there too
  const small = names
    .filter((name) => name.includes('.woff2'))
    .map((name) => name.replace(HASH, ''));
  return names
    .filter(
      (name) =>
        !name.includes('.ttf') || !small.includes(name.replace(HASH, ''))
    )
    .map((name) => `/${name}`);
}

const isFont = (file: string) => file.startsWith('/media/');

const isOnPage = (file: string) =>
  !!document.querySelector(
    `[src$="${file.slice(1)}"], [href$="${file.slice(1)}"]`
  );

/**
 * Keeps the running version on this device, so that the unit list opens without
 * a connection: the document, and every file it leads to. Never rejects:
 * offline is an extra.
 *
 * The files come from the browser's own cache, as this page just loaded them.
 */
export async function keepForOffline() {
  const { connection, serviceWorker } = navigator as Navigator & {
    connection?: { saveData: boolean };
  };
  if (!serviceWorker || connection?.saveData) return;

  try {
    const page = await fetch('/');
    const html = await page.text();
    const files = new Set(filesIn(html));
    const named = [...files].filter((file) => !isFont(file));
    // After a deploy, the next visit loads the new version and keeps it
    if (!page.ok || !named.length || !named.every(isOnPage)) return;

    // Without a worker nothing would serve the files, or ever delete them.
    // Registering alone does not tell: it skips a file the browser knows
    const script = await fetch(WORKER, { method: 'HEAD', cache: 'no-store' });
    // An overloaded server or a rate limit says nothing about the file
    if (!script.ok && script.status !== 404) return;
    const isScript =
      script.ok && script.headers.get('content-type')?.includes('javascript');
    const hasWorker =
      isScript &&
      (await serviceWorker.register(WORKER).then(
        () => true,
        () => false
      ));
    if (!hasWorker) {
      await caches.delete(CACHE);
      return;
    }

    const cache = await caches.open(CACHE);
    // Also visits the files that are added on the way
    for (const file of files) {
      let copy = await cache.match(file);
      if (!copy) {
        copy = await download(file);
        if (copy) await cache.put(file, copy.clone());
      }
      if (copy && !isFont(file))
        filesIn(await copy.text()).forEach((name) => files.add(name));
    }

    // The document goes last, so it never names a file that is not here
    const headers = new Headers(page.headers);
    headers.delete('content-encoding');
    headers.set('kept-at', String(Date.now()));
    await cache.put('/', new Response(html, { headers }));
    for (const { url } of await cache.keys()) {
      const { pathname, search } = new URL(url);
      if (pathname !== '/' && !files.has(pathname + search))
        await cache.delete(url);
    }
  } catch {
    // Private window, full disk or a dropped connection: next visit, perhaps
  }
}

async function download(file: string) {
  // Most fonts are never used, so only those the browser has are worth it
  if (isFont(file))
    return fetch(file, { cache: 'only-if-cached', mode: 'same-origin' }).then(
      (response) => (response.ok ? response : undefined),
      () => undefined
    );

  const response = await fetch(file, { cache: 'force-cache' });
  if (!response.ok) throw new Error(`${response.status} from ${file}`);
  return response;
}
