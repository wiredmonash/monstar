import type { Redis } from '@upstash/redis';
import mongoose from 'mongoose';
import request from 'supertest';

import NotionProvider from '@domains/recruitment/jobs/notion.gateway';
import CacheProvider from '@infrastructure/cache/cache';
import { accessTokenCookie, getCsrf } from '@shared/testing/helpers';

describe('clearing the cache', () => {
  const realClient = CacheProvider.CLIENT;
  const client = { keys: vi.fn(), del: vi.fn() };

  const clearAll = () => request(global.app).get('/api/admin/invalidate-cache');
  const clearJobs = async () => {
    const { token, cookies } = await getCsrf(global.app);
    const user = accessTokenCookie(new mongoose.Types.ObjectId());
    return request(global.app)
      .post('/api/v2/jobs/refresh-cache')
      .set('Cookie', [...cookies, user].join('; '))
      .set('x-csrf-token', token);
  };
  const requests = [
    ['GET /api/admin/invalidate-cache', clearAll],
    ['POST /api/v2/jobs/refresh-cache', clearJobs],
  ] as const;

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    CacheProvider.CLIENT = client as unknown as Redis;
    client.keys.mockReset().mockResolvedValue(['jobs:all']);
    client.del.mockReset().mockResolvedValue(1);
  });

  afterEach(() => {
    CacheProvider.CLIENT = realClient;
    vi.restoreAllMocks();
  });

  it.each(requests)('%s answers 200 when it worked', async (_name, send) => {
    expect((await send()).status).toBe(200);
    expect(client.del).toHaveBeenCalledExactlyOnceWith('jobs:all');
  });

  it.each(requests)('%s answers 500 when Redis fails', async (_name, send) => {
    client.del.mockRejectedValue(new Error('redis down'));

    expect((await send()).status).toBe(500);
  });

  it('still forgets the job metadata when Redis fails', async () => {
    const forget = vi.spyOn(NotionProvider, 'clearMetaCache');
    client.del.mockRejectedValue(new Error('redis down'));

    await clearJobs();

    expect(forget).toHaveBeenCalledOnce();
  });
});
