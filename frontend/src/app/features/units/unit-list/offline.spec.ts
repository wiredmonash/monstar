import { keepForOffline } from './offline';

const CACHE = 'app-1';
const FONT = '/media/icons-ABC.woff2?v=3.19';

describe('keepForOffline', () => {
  let loaded: string[];
  let asked: Request[];

  beforeEach(async () => {
    await caches.delete(CACHE);
    loaded = ['/main-1.js', FONT];
    asked = [];
    spyOn(performance, 'getEntriesByType').and.callFake(() =>
      loaded.map(
        (file) => ({ name: location.origin + file }) as PerformanceEntry
      )
    );
    spyOn(window, 'fetch').and.callFake(
      async () => new Response(`<script src="${loaded[0].slice(1)}">`)
    );
    // Stores what the real one would download
    spyOn(Cache.prototype, 'addAll').and.callFake(async function (
      this: Cache,
      files: Iterable<RequestInfo>
    ) {
      for (const file of files) {
        asked.push(file as Request);
        await this.put(file, new Response('file'));
      }
    });
    spyOn(navigator.serviceWorker, 'register');
  });

  afterEach(() => caches.delete(CACHE));

  const addresses = () =>
    asked.map(({ url }) => url.slice(location.origin.length));

  it('keeps a file under the exact address the page asks for', async () => {
    await keepForOffline();

    expect(addresses()).toEqual(['/main-1.js', FONT]);
    const cache = await caches.open(CACHE);
    expect(await cache.match(FONT)).toBeDefined();
    expect(await cache.match(FONT.split('?')[0])).toBeUndefined();
    expect(navigator.serviceWorker.register).toHaveBeenCalled();
  });

  it('takes the copy the browser has, and only once', async () => {
    await keepForOffline();
    expect(asked.every((file) => file.cache === 'force-cache')).toBeTrue();

    await keepForOffline();
    expect(asked.length).toBe(2);
  });

  it('drops the files of an older version', async () => {
    await keepForOffline();
    loaded = ['/main-2.js', FONT];
    await keepForOffline();

    expect(addresses()).toEqual(['/main-1.js', FONT, '/main-2.js']);
    const cache = await caches.open(CACHE);
    expect(await cache.match('/main-1.js')).toBeUndefined();
    expect(await cache.match(FONT)).toBeDefined();
  });
});
