import { keepForOffline } from './offline';

const CACHE = 'app-1';
const WORKER = '/offline-worker.js';
const DAY_MS = 24 * 60 * 60 * 1000;
const ICONS = '/media/icons-AAAAAAAA.woff2';

type Listeners = Record<string, (event: unknown) => void>;

/**
 * Runs offline.ts and public/offline-worker.js together, over days of visits to
 * a small site. The cache is the real one. The rest of the browser is played.
 */
describe('offline support over several days', () => {
  let source: string;
  let site: Record<string, { body: string; type?: string; status?: number }>;
  let online: boolean;
  let browserHas: Set<string>;
  let asked: string[];
  let installed: Listeners | undefined;
  let controller: Listeners | undefined;
  let work: Promise<unknown>[];
  let tags: HTMLElement[];
  let today: number;

  beforeAll(async () => {
    source = await (await fetch(WORKER)).text();
  });

  beforeEach(async () => {
    await caches.delete(CACHE);
    site = {
      '/': {
        body: '<link href="styles-STYLE001.css"><script src="main-MAIN0001.js">',
      },
      '/main-MAIN0001.js': { body: 'import("./chunk-LIST0001.js")' },
      '/chunk-LIST0001.js': { body: 'list' },
      '/styles-STYLE001.css': {
        body: 'url("./media/icons-AAAAAAAA.woff2") url("./media/icons-BBBBBBBB.ttf")',
      },
      [ICONS]: { body: 'icons' },
      '/media/icons-BBBBBBBB.ttf': { body: 'icons' },
      [WORKER]: { body: '', type: 'text/javascript' },
    };
    online = true;
    browserHas = new Set();
    asked = [];
    installed = undefined;
    controller = undefined;
    work = [];
    tags = [];
    today = 0;
    spyOn(Date, 'now').and.callFake(() => today * DAY_MS);
    spyOn(window, 'fetch').and.callFake((input, init) =>
      send(new Request(input, init))
    );
    spyOn(navigator.serviceWorker, 'register').and.callFake(async () => {
      // The browser does not look up a worker it still has, nor, in some
      // versions, one that left while its page was open
      if (!installed && controller) installed = controller;
      if (!installed) {
        const { ok, headers } = await network(new Request(WORKER));
        if (!ok || !headers.get('content-type')!.includes('javascript'))
          throw new TypeError('no script');
        installed = controller = install();
      }
      return {} as ServiceWorkerRegistration;
    });
  });

  afterEach(async () => {
    tags.forEach((tag) => tag.remove());
    await caches.delete(CACHE);
  });

  function install() {
    const listeners: Listeners = {};
    const self = {
      location: { origin: location.origin, href: location.origin + WORKER },
      registration: { unregister: async () => (installed = undefined) },
      addEventListener: (type: string, listener: (event: unknown) => void) =>
        (listeners[type] = listener),
    };
    new Function('self', 'caches', 'fetch', source)(
      self,
      caches,
      (input: RequestInfo, init?: RequestInit) =>
        network(input instanceof Request ? input : new Request(input, init))
    );
    return listeners;
  }

  async function network(request: Request) {
    const path = new URL(request.url).pathname;
    asked.push(path);
    if (request.cache === 'only-if-cached') {
      if (!browserHas.has(path)) throw new TypeError('not in the cache');
    } else if (!online) throw new TypeError('offline');
    const file = site[path === '/list' ? '/' : path];
    const { body, type, status } = file ?? { body: '', status: 404 };
    browserHas.add(path);
    return new Response(body, {
      status,
      headers: { 'content-type': type ?? 'text/html' },
    });
  }

  /** Sends a request the way the browser does: past the worker, if any. */
  async function send(request: Request): Promise<Response> {
    let answer: Promise<Response> | undefined;
    controller?.['fetch']({
      request,
      respondWith: (response: Promise<Response>) => (answer = response),
      waitUntil: (task: Promise<unknown>) => work.push(task),
    });
    return answer ?? network(request);
  }

  /** A request that the browser makes for a page. Scripts cannot build one. */
  function load(path: string, destination: string) {
    const request = new Request(path);
    Object.defineProperty(request, 'destination', { value: destination });
    if (destination === 'document')
      Object.defineProperty(request, 'mode', { value: 'navigate' });
    return send(request);
  }

  /** Opens the unit list on a day and stays until its files are kept. */
  async function visit(day: number, connection: 'online' | 'offline') {
    today = day;
    online = connection === 'online';
    controller = installed;
    try {
      const html = await (await load('/list', 'document')).text();
      tags.forEach((tag) => tag.remove());
      tags = html.match(/[\w-]+\.(js|css)/g)!.map((file) => {
        const tag = document.createElement('link');
        tag.setAttribute('href', file);
        document.head.append(tag);
        return tag;
      });
      const files = await Promise.all([
        load('/styles-STYLE001.css', 'style'),
        load('/main-MAIN0001.js', 'script'),
        load('/chunk-LIST0001.js', 'script'),
        load(ICONS, 'font'),
      ]);
      if (!files.every(({ ok }) => ok)) return 'broken';
    } catch {
      return 'no page';
    } finally {
      await Promise.all(work.splice(0));
    }
    await keepForOffline();
    await Promise.all(work.splice(0));
    return 'opens';
  }

  const leftovers = async () => ({
    worker: !!installed,
    files: await caches.has(CACHE),
  });

  it('opens offline from the first visit on', async () => {
    expect(await visit(0, 'online')).toBe('opens');
    expect(await visit(1, 'offline')).toBe('opens');
    expect(await visit(1, 'online')).toBe('opens');
    expect(await visit(2, 'offline')).toBe('opens');
  });

  it('works again after a break longer than the copy may live', async () => {
    await visit(0, 'online');
    expect(await visit(16, 'online')).toBe('opens');
    expect(await visit(17, 'offline')).toBe('opens');
    expect(await visit(33, 'offline')).toBe('no page');
    expect(await leftovers()).toEqual({ worker: false, files: false });

    await visit(34, 'online');
    expect(await visit(35, 'offline')).toBe('opens');
  });

  it('does not make the copy younger on visits without a connection', async () => {
    await visit(0, 'online');
    expect(await visit(8, 'offline')).toBe('opens');
    expect(await visit(13, 'offline')).toBe('opens');
    expect(await visit(15, 'offline')).toBe('no page');
  });

  it('works again after the browser threw the files away', async () => {
    await visit(0, 'online');
    await caches.delete(CACHE);
    expect(await visit(1, 'offline')).toBe('no page');
    await visit(2, 'online');

    expect(await visit(3, 'offline')).toBe('opens');
  });

  const answers = {
    'one stray 404': { body: '', status: 404 },
    "a proxy's page in place of the worker": { body: 'Sign in' },
  };
  for (const [name, answer] of Object.entries(answers))
    it(`works again after ${name}`, async () => {
      await visit(0, 'online');
      const worker = site[WORKER];
      site[WORKER] = answer;
      await visit(1, 'online');
      site[WORKER] = worker;
      await visit(2, 'online');

      expect(await visit(3, 'offline')).toBe('opens');
    });

  it('keeps nothing once the worker is gone from the site', async () => {
    await visit(0, 'online');
    delete site[WORKER];
    for (const day of [1, 2]) {
      expect(await visit(day, 'online')).toBe('opens');
      expect(await leftovers()).toEqual({ worker: false, files: false });
    }

    expect(await visit(3, 'offline')).toBe('no page');
  });

  it('never asks for a font that has a smaller twin', async () => {
    await visit(0, 'online');

    expect(asked).toContain(ICONS);
    expect(asked).not.toContain('/media/icons-BBBBBBBB.ttf');
  });
});
