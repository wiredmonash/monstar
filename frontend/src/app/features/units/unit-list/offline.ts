const CACHE = 'app-1';

const addressOf = ({ pathname, search }: URL) => pathname + search;

/**
 * Keeps the files of the running version on this device, so that the unit list
 * opens without a connection. Never rejects: offline is an extra.
 *
 * The files come from the browser's own cache, as this page just loaded them.
 */
export async function keepForOffline() {
  const { connection } = navigator as Navigator & {
    connection?: { saveData: boolean };
  };
  if (connection?.saveData) return;

  try {
    // Every page's script arrives after the first one (PreloadAllModules)
    const files = new Set(
      performance
        .getEntriesByType('resource')
        .map(({ name }) => new URL(name))
        .filter(
          ({ origin, pathname }) =>
            origin === location.origin &&
            /\.(js|css|woff2|ttf)$/.test(pathname) &&
            // Vercel's analytics, which ad blockers stop
            !pathname.startsWith('/_vercel/')
        )
        // Icon fonts carry a query, and another address is another file
        .map(addressOf)
    );

    // After a deploy the document names files that this page never loaded
    const main = [...files].find((file) => file.startsWith('/main-'));
    const page = await fetch('/');
    if (!main || !(await page.clone().text()).includes(main.slice(1))) return;

    const cache = await caches.open(CACHE);
    const kept = (await cache.keys()).map(({ url }) => addressOf(new URL(url)));
    // A name holds a hash of its content, so a file we have is never outdated,
    // and the copy that the browser has needs no check with the server
    await cache.addAll(
      [...files]
        .filter((file) => !kept.includes(file))
        .map((file) => new Request(file, { cache: 'force-cache' }))
    );
    await cache.put('/', page);
    await Promise.all(
      kept
        .filter((file) => file !== '/' && !files.has(file))
        .map((file) => cache.delete(file))
    );
    await navigator.serviceWorker.register('/offline-worker.js');
  } catch {
    // Private window, full disk or a dropped connection: next visit, perhaps
  }
}
