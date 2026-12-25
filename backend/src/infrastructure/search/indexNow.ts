import { waitUntil } from '@vercel/functions';

import CacheProvider from '@infrastructure/cache/cache';

const SITE = 'https://monstar.wired.org.au';

// Not a secret: frontend/public/<key>.txt shows it, to prove that we own the site
const KEY = '9baf07b98c2cad117eb15710f214b814';

// IndexNow asks for at least this many seconds between two pings for one page
const PAUSE = 600;

/**
 * Tell Bing and the other IndexNow search engines that a unit's page changed.
 * Runs in the background and never fails, so nobody waits for it.
 *
 * Off unless INDEXNOW_ENABLED is set, and then only on the production
 * deployment, because previews and local copies do not change the real page.
 *
 * Docs: https://www.indexnow.org/documentation
 */
export function announceUnitPage(unitCode: string) {
  if (process.env.INDEXNOW_ENABLED !== 'true') return;
  if (process.env.VERCEL_ENV !== 'production') return;

  // Vercel may pause the function once the response is sent. This keeps it up.
  waitUntil(submit(`${SITE}/unit/${unitCode.toLowerCase()}`));
}

async function submit(url: string) {
  try {
    // The cache remembers the last answer, so quick repeats send nothing
    await CacheProvider.getOrSet(`indexnow:${url}`, () => ping(url), PAUSE);
  } catch (error) {
    console.error('IndexNow ping failed:', error);
  }
}

async function ping(url: string) {
  const query = new URLSearchParams({ url, key: KEY });
  const res = await fetch(`https://api.indexnow.org/indexnow?${query}`, {
    signal: AbortSignal.timeout(5000),
  });
  await res.body?.cancel();
  if (!res.ok) console.error(`IndexNow answered ${res.status} for ${url}`);
  return res.status;
}
