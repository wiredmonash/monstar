import request from 'supertest';

import CacheProvider from '@infrastructure/cache/cache';

describe('GET /api/admin/invalidate-cache', () => {
  const clearAll = () => request(global.app).get('/api/admin/invalidate-cache');

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('answers 200 when it worked', async () => {
    const invalidate = vi.spyOn(CacheProvider, 'invalidate');

    expect((await clearAll()).status).toBe(200);
    expect(invalidate).toHaveBeenCalledExactlyOnceWith('*');
  });

  it('answers 500 when Redis fails', async () => {
    vi.spyOn(CacheProvider, 'invalidate').mockRejectedValue(
      new Error('redis down')
    );

    expect((await clearAll()).status).toBe(500);
  });
});
