import mongoose from 'mongoose';
import request from 'supertest';

import { NotionGateway } from '@domains/recruitment/jobs';
import CacheProvider from '@infrastructure/cache/cache';
import { accessTokenCookie, getCsrf } from '@shared/testing/helpers';

describe('clearing the cache', () => {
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
    ['GET /api/admin/invalidate-cache', clearAll, '*'],
    ['POST /api/v2/jobs/refresh-cache', clearJobs, 'jobs:*'],
  ] as const;

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(requests)(
    '%s answers 200 when it worked',
    async (_name, send, pattern) => {
      const invalidate = vi.spyOn(CacheProvider, 'invalidate');

      expect((await send()).status).toBe(200);
      expect(invalidate).toHaveBeenCalledExactlyOnceWith(pattern);
    }
  );

  it.each(requests)('%s answers 500 when Redis fails', async (_name, send) => {
    vi.spyOn(CacheProvider, 'invalidate').mockRejectedValue(
      new Error('redis down')
    );

    expect((await send()).status).toBe(500);
  });

  it('still forgets the job metadata when Redis fails', async () => {
    const forget = vi.spyOn(NotionGateway, 'clearMetaCache');
    vi.spyOn(CacheProvider, 'invalidate').mockRejectedValue(
      new Error('redis down')
    );

    await clearJobs();

    expect(forget).toHaveBeenCalledOnce();
  });
});
