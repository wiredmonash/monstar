import fs from 'fs';
import path from 'path';

import request from 'supertest';

import CacheProvider from '@infrastructure/cache/cache';
import {
  accessTokenCookie,
  getCsrf,
  seedReactionGraph,
  seedUserWithReview,
} from '@shared/testing/helpers';

// What Vercel puts here for each request (get-context.js in @vercel/functions)
const CONTEXT = Symbol.for('@vercel/request-context');
const context = globalThis as unknown as Record<symbol, unknown>;

const PUBLIC = path.join(process.cwd(), '..', 'frontend', 'public');

const review = {
  title: 'Testing title',
  semester: 'First semester',
  grade: 'HD',
  year: 2025,
  overallRating: 5,
  relevancyRating: 5,
  contentRating: 5,
  facultyRating: 5,
  description: 'The quick brown fox jumps over the lazy dog',
};

const send = async (
  userId: string,
  method: 'post' | 'put' | 'delete' | 'patch',
  url: string,
  body = {}
) => {
  const { token, cookies } = await getCsrf(global.app);
  return request(global.app)
    [method](`/api/v2/reviews/${url}`)
    .set('Cookie', [...cookies, accessTokenCookie(userId)].join('; '))
    .set('x-csrf-token', token)
    .send(body);
};

describe('IndexNow pings', () => {
  const realCache = CacheProvider.CLIENT;
  const ping = vi.fn<typeof fetch>();
  const waitUntil = vi.fn<(task: Promise<unknown>) => void>();
  const pinged = () =>
    ping.mock.calls.map(([url]) => new URL(url as string).searchParams);

  beforeEach(() => {
    ping.mockReset().mockResolvedValue(new Response());
    waitUntil.mockReset();
    vi.stubGlobal('fetch', ping);
    vi.stubEnv('INDEXNOW_ENABLED', 'true');
    vi.stubEnv('VERCEL_ENV', 'production');
    context[CONTEXT] = { get: () => ({ waitUntil }) };
  });

  afterEach(() => {
    delete context[CONTEXT];
    CacheProvider.CLIENT = realCache;
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('names the page of the unit when a review is posted, edited or deleted', async () => {
    const { userId, reviewId } = await seedUserWithReview();
    const unitPage = 'https://monstar.wired.org.au/unit/';

    const created = await send(userId, 'post', 'FIT5145/create', review);
    expect(created.status).toBe(201);
    expect(pinged().map((query) => query.get('url'))).toEqual([
      `${unitPage}fit5145`,
    ]);

    const updated = await send(userId, 'put', `update/${reviewId}`, {
      title: 'New title',
    });
    expect(updated.status).toBe(200);
    const deleted = await send(userId, 'delete', `delete/${reviewId}`);
    expect(deleted.status).toBe(200);
    expect(
      pinged()
        .slice(1)
        .map((query) => query.get('url'))
    ).toEqual([`${unitPage}acb2420`, `${unitPage}acb2420`]);

    // Vercel keeps the function running until these are done
    expect(waitUntil).toHaveBeenCalledTimes(3);
  });

  it('sends the key that the site publishes', async () => {
    const { userId, reviewId } = await seedUserWithReview();
    await send(userId, 'delete', `delete/${reviewId}`);

    const [endpoint] = ping.mock.calls[0];
    expect(endpoint).toMatch(/^https:\/\/api\.indexnow\.org\/indexnow\?/);
    const key = pinged()[0].get('key')!;
    expect(key).toMatch(/^[a-zA-Z0-9-]{8,128}$/);
    expect(fs.readFileSync(path.join(PUBLIC, `${key}.txt`), 'utf8')).toBe(key);
  });

  it('does not hold up the request while IndexNow is silent', async () => {
    ping.mockReturnValue(new Promise(() => {}));
    const { userId, reviewId } = await seedUserWithReview();

    const res = await send(userId, 'delete', `delete/${reviewId}`);

    expect(res.status).toBe(200);
    expect(ping).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['is down', () => Promise.reject(new Error('down'))],
    ['refuses', () => Promise.resolve(new Response('', { status: 429 }))],
  ])('only logs it when IndexNow %s', async (_case, answer) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    ping.mockImplementation(answer);
    const { userId, reviewId } = await seedUserWithReview();

    const res = await send(userId, 'delete', `delete/${reviewId}`);

    expect(res.status).toBe(200);
    await expect(waitUntil.mock.calls[0][0]).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledTimes(1);
  });

  it('sends one ping for a unit that changes twice in ten minutes', async () => {
    const cache = new Map<string, unknown>();
    const setex = vi.fn(async (key: string, _ttl: number, value: string) => {
      cache.set(key, JSON.parse(value));
    });
    CacheProvider.CLIENT = {
      get: async (key: string) => cache.get(key) ?? null,
      setex,
    } as unknown as typeof CacheProvider.CLIENT;
    const { userId, reviewId } = await seedUserWithReview();

    for (const title of ['First title', 'Second title']) {
      const res = await send(userId, 'put', `update/${reviewId}`, { title });
      expect(res.status).toBe(200);
      await waitUntil.mock.lastCall![0];
    }

    expect(ping).toHaveBeenCalledTimes(1);
    expect(setex.mock.calls[0][1]).toBe(600);
  });

  it.each([
    ['it is not switched on', undefined, 'production'],
    ['this is a preview', 'true', 'preview'],
    ['this is not Vercel', 'true', undefined],
  ])('stays silent when %s', async (_case, enabled, environment) => {
    vi.stubEnv('INDEXNOW_ENABLED', enabled);
    vi.stubEnv('VERCEL_ENV', environment);
    const { userId, reviewId } = await seedUserWithReview();

    const res = await send(userId, 'delete', `delete/${reviewId}`);

    expect(res.status).toBe(200);
    expect(ping).not.toHaveBeenCalled();
  });

  it('stays silent when no review changed', async () => {
    const { reactorId, reviewId } = await seedReactionGraph();

    const refused = await send(reactorId, 'delete', `delete/${reviewId}`);
    expect(refused.status).toBe(401);
    const liked = await send(
      reactorId,
      'patch',
      `toggle-reaction/${reviewId}`,
      { reactionType: 'like' }
    );
    expect(liked.status).toBe(200);
    expect(ping).not.toHaveBeenCalled();
  });
});
