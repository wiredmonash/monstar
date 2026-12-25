import { keepForOffline } from './offline';

const CACHE = 'app-1';
const FONT = '/media/icons-AAAAAAAA.woff2?v=3.19';

describe('keepForOffline', () => {
  /** What the server has. */
  let site: Record<string, string>;
  let hasFont: boolean;
  let asked: { file: string; cache: string }[];
  let tags: HTMLElement[];
  let workerStatus: number;

  /** Puts a version on the server. */
  function deploy(main: string, styles: string, search: string) {
    // It names the search, so its own name changes along
    const list = `LIST${search.slice(-4)}`;
    site = {
      // The build copies the first styles into the document, fonts included
      '/': `<style>url("./media/icons-AAAAAAAA.woff2?v=3.19")</style><link href="styles-${styles}.css"><script src="main-${main}.js"></script>`,
      [`/main-${main}.js`]: `import("./chunk-${list}.js")`,
      [`/chunk-${list}.js`]: `import("./chunk-${search}.js")`,
      [`/chunk-${search}.js`]: 'find',
      [`/styles-${styles}.css`]: `url("./media/icons-AAAAAAAA.woff2?v=3.19")`,
      [FONT]: 'font',
    };
  }

  /** Opens the version that is on the server. */
  function load() {
    tags.forEach((tag) => tag.remove());
    tags = site['/'].match(/[\w-]+\.(js|css)/g)!.map((file) => {
      const tag = document.createElement('link');
      tag.setAttribute('href', file);
      document.head.append(tag);
      return tag;
    });
  }

  beforeEach(async () => {
    await caches.delete(CACHE);
    asked = [];
    tags = [];
    workerStatus = 200;
    hasFont = true;
    deploy('MAIN0001', 'STYLE001', 'SEARCH01');
    load();
    const answer = async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const file = request.url.slice(location.origin.length);
      if (file === '/offline-worker.js')
        return new Response(null, {
          status: workerStatus,
          headers: { 'content-type': 'text/javascript' },
        });
      asked.push({ file, cache: request.cache });
      if (request.cache === 'only-if-cached' && !hasFont)
        throw new TypeError('Failed to fetch');
      return new Response(site[file], { status: file in site ? 200 : 404 });
    };
    spyOn(window, 'fetch').and.callFake(answer);
    spyOn(navigator.serviceWorker, 'register').and.resolveTo(
      {} as ServiceWorkerRegistration
    );
  });

  afterEach(async () => {
    tags.forEach((tag) => tag.remove());
    await caches.delete(CACHE);
  });

  const kept = async () => {
    const cache = await caches.open(CACHE);
    return (await cache.keys())
      .map(({ url }) => url.slice(location.origin.length))
      .sort();
  };
  const files = () => Object.keys(site).sort();

  it('keeps every file the document leads to, used yet or not', async () => {
    await keepForOffline();

    expect(await kept()).toEqual(files());
    expect(navigator.serviceWorker.register).toHaveBeenCalled();
  });

  it('takes the copies the browser has, and only once', async () => {
    await keepForOffline();
    const copies = asked.filter(({ file }) => file !== '/');
    expect(copies.length).toBe(5);
    expect(
      copies.every(({ file, cache }) =>
        file === FONT ? cache === 'only-if-cached' : cache === 'force-cache'
      )
    ).toBeTrue();

    await keepForOffline();
    expect(asked.length).toBe(7);
    expect(asked.at(-1)!.file).toBe('/');
  });

  it('never downloads a font the page did not use', async () => {
    hasFont = false;
    await keepForOffline();

    expect(await kept()).toEqual(files().filter((file) => file !== FONT));
  });

  it('waits for the next visit when a deploy changed only the styles', async () => {
    await keepForOffline();
    const before = await kept();
    deploy('MAIN0001', 'STYLE002', 'SEARCH01');
    await keepForOffline();

    expect(await kept()).toEqual(before);
    const page = await (await caches.open(CACHE)).match('/');
    expect(await page!.text()).toContain('styles-STYLE001.css');
  });

  it('replaces an older version, files and all', async () => {
    await keepForOffline();
    deploy('MAIN0002', 'STYLE002', 'SEARCH02');
    load();
    await keepForOffline();

    expect(await kept()).toEqual(files());
  });

  it('keeps the older version when a file of the new one is missing', async () => {
    await keepForOffline();
    deploy('MAIN0002', 'STYLE002', 'SEARCH02');
    load();
    delete site['/chunk-SEARCH02.js'];
    await keepForOffline();

    const cache = await caches.open(CACHE);
    expect(await (await cache.match('/'))!.text()).toContain('MAIN0001');
    expect(await cache.match('/chunk-SEARCH01.js')).toBeDefined();
  });

  it('dates the document, so that the worker can tell its age', async () => {
    const start = Date.now();
    await keepForOffline();

    const page = await (await caches.open(CACHE)).match('/');
    const date = Number(page!.headers.get('kept-at'));
    expect(date).toBeGreaterThanOrEqual(start);
    expect(date).toBeLessThanOrEqual(Date.now());
  });

  it('deletes the kept version only once the worker is really gone', async () => {
    await keepForOffline();
    for (workerStatus of [403, 429, 503]) {
      await keepForOffline();
      expect(await kept()).toEqual(files());
    }

    workerStatus = 404;
    await keepForOffline();
    expect(await caches.has(CACHE)).toBeFalse();
  });

  it('keeps nothing when the worker cannot be installed', async () => {
    (navigator.serviceWorker.register as jasmine.Spy).and.rejectWith(
      new TypeError('404')
    );
    await keepForOffline();

    expect(await caches.has(CACHE)).toBeFalse();
  });

  it('keeps nothing where no worker can serve it', async () => {
    Object.defineProperty(navigator, 'serviceWorker', {
      value: undefined,
      configurable: true,
    });
    try {
      await keepForOffline();
    } finally {
      delete (navigator as { serviceWorker?: unknown }).serviceWorker;
    }

    expect(asked).toEqual([]);
    expect(await caches.has(CACHE)).toBeFalse();
  });
});
