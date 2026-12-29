const CACHE = 'app-1';
const DAY_MS = 24 * 60 * 60 * 1000;

/** Runs public/offline-worker.js without installing it in the test's browser. */
describe('offline-worker.js', () => {
  let source: string;
  let handlers: Record<string, (event: unknown) => void>;
  let network: jasmine.Spy<(request: unknown) => Promise<Response>>;
  let unregister: jasmine.Spy;

  beforeAll(async () => {
    source = await (await fetch('/offline-worker.js')).text();
    expect(source).toContain('skipWaiting');
  });

  beforeEach(async () => {
    handlers = {};
    unregister = jasmine.createSpy('unregister');
    network = jasmine.createSpy('fetch').and.rejectWith(new TypeError('off'));
    const self = {
      location: {
        origin: location.origin,
        href: `${location.origin}/offline-worker.js`,
      },
      registration: { unregister },
      skipWaiting: () => {},
      addEventListener: (type: string, handler: (event: unknown) => void) =>
        (handlers[type] = handler),
    };
    new Function('self', 'caches', 'fetch', source)(self, caches, network);
    await caches.delete(CACHE);
    await keep(0);
  });

  afterEach(() => caches.delete(CACHE));

  async function keep(days: number) {
    const cache = await caches.open(CACHE);
    const date = String(Date.now() - days * DAY_MS);
    await cache.put('/', new Response('app', { headers: { 'kept-at': date } }));
    await cache.put('/main-1.js', new Response('main'));
  }

  /** The worker's answer, or undefined where it leaves the request alone. */
  async function ask(path: string, destination = 'document') {
    let answer: Promise<Response> | undefined;
    const rest: Promise<unknown>[] = [];
    const request = new Request(path);
    // Only the browser can make these
    Object.defineProperty(request, 'destination', { value: destination });
    if (destination === 'document')
      Object.defineProperty(request, 'mode', { value: 'navigate' });
    handlers['fetch']({
      request,
      respondWith: (response: Promise<Response>) => (answer = response),
      waitUntil: (work: Promise<unknown>) => rest.push(work),
    });
    const text = await answer?.then(
      async (response) => `${response.status} ${await response.text()}`,
      () => 'failed'
    );
    await Promise.all(rest);
    return text;
  }

  /** Online: pages load, and the worker's own address answers with this. */
  const online = (status: number, type = 'text/javascript') =>
    network.and.callFake(async (request) =>
      String(request).endsWith('/offline-worker.js')
        ? new Response(null, { status, headers: { 'content-type': type } })
        : new Response('new')
    );

  it('opens the list and the home page without a connection', async () => {
    expect(await ask('/list?search=fit')).toBe('200 app');
    expect(await ask('/')).toBe('200 app');
    expect(await ask('/main-1.js', 'script')).toBe('200 main');
  });

  it('leaves every other page and the API to the browser', async () => {
    expect(await ask('/unit/fit2004')).toBeUndefined();
    expect(await ask('/listing')).toBeUndefined();
    expect(await ask('/api/v2/units/filter', '')).toBeUndefined();
    // What the page itself fetches, such as the files to keep
    expect(await ask('/main-1.js', '')).toBeUndefined();
  });

  it('shows the new page to someone online', async () => {
    online(200);

    expect(await ask('/list')).toBe('200 new');
    expect(unregister).not.toHaveBeenCalled();
    expect(await caches.has(CACHE)).toBeTrue();
  });

  it('serves a file that a deploy removed', async () => {
    network.and.callFake(async () => new Response('', { status: 404 }));

    expect(await ask('/main-1.js', 'script')).toBe('200 main');
  });

  it('stays when only a file fails, however old its copy', async () => {
    await keep(15);
    await ask('/other.js', 'script');

    expect(unregister).not.toHaveBeenCalled();
    expect(await caches.has(CACHE)).toBeTrue();
  });

  it('unregisters even if its files cannot be deleted', async () => {
    await keep(15);
    const remove = spyOn(CacheStorage.prototype, 'delete');
    remove.and.rejectWith(new Error('disk'));

    expect(await ask('/list')).toBe('failed');
    remove.and.callThrough();
    expect(unregister).toHaveBeenCalled();
  });

  it('never serves a copy older than two weeks, and deletes it', async () => {
    await keep(13);
    expect(await ask('/list')).toBe('200 app');

    await keep(15);
    expect(await ask('/list')).toBe('failed');
    expect(await caches.has(CACHE)).toBeFalse();
    expect(unregister).toHaveBeenCalled();
  });

  for (const page of ['/list', '/unit/fit2004'])
    it(`removes itself on ${page} once the site no longer has it`, async () => {
      online(404);
      await ask(page);

      expect(unregister).toHaveBeenCalled();
      expect(await caches.has(CACHE)).toBeFalse();
    });

  it('also removes itself where a page answers in its place', async () => {
    online(200, 'text/html');
    await ask('/list');

    expect(unregister).toHaveBeenCalled();
  });

  it('stays through a server error or a lost connection', async () => {
    online(503);
    await ask('/list');
    network.and.rejectWith(new TypeError('off'));
    await ask('/list');

    expect(unregister).not.toHaveBeenCalled();
    expect(await caches.has(CACHE)).toBeTrue();
  });
});
