import type { Redis } from '@upstash/redis';

import CacheProvider from './cache';

describe(CacheProvider.getOrSet.name, () => {
  const client = { get: vi.fn(), setex: vi.fn() };
  const fetchFn = vi.fn();
  const realClient = CacheProvider.CLIENT;

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    CacheProvider.CLIENT = client as unknown as Redis;
    client.get.mockReset().mockResolvedValue(null);
    client.setex.mockReset().mockResolvedValue('OK');
    fetchFn.mockReset().mockResolvedValue(['fresh']);
  });

  afterEach(() => {
    CacheProvider.CLIENT = realClient;
    vi.restoreAllMocks();
  });

  it('returns a cached value without fetching', async () => {
    client.get.mockResolvedValue(['cached']);

    expect(await CacheProvider.getOrSet('key', fetchFn)).toEqual(['cached']);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('fetches and stores the value on a miss', async () => {
    expect(await CacheProvider.getOrSet('key', fetchFn, 60)).toEqual(['fresh']);
    expect(client.setex).toHaveBeenCalledWith('key', 60, '["fresh"]');
  });

  it('does not store a skipped value', async () => {
    fetchFn.mockResolvedValue(CacheProvider.SKIP_CACHE);

    expect(await CacheProvider.getOrSet('key', fetchFn)).toEqual([]);
    expect(client.setex).not.toHaveBeenCalled();
  });

  it('fetches once and passes the error on when the fetch fails', async () => {
    fetchFn.mockRejectedValue(new Error('source down'));

    await expect(CacheProvider.getOrSet('key', fetchFn)).rejects.toThrow(
      'source down'
    );
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it.each(['get', 'setex'] as const)(
    'fetches once and returns the value when Redis fails to %s',
    async (command) => {
      client[command].mockRejectedValue(new Error('redis down'));

      expect(await CacheProvider.getOrSet('key', fetchFn)).toEqual(['fresh']);
      expect(fetchFn).toHaveBeenCalledTimes(1);
    }
  );

  it('fetches once when one cached lookup fails inside another', async () => {
    fetchFn.mockRejectedValue(new Error('source down'));

    // The open jobs list reads the full jobs list, which has its own entry
    await expect(
      CacheProvider.getOrSet('open', () =>
        CacheProvider.getOrSet('all', fetchFn)
      )
    ).rejects.toThrow('source down');
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});

describe(CacheProvider.invalidate.name, () => {
  const client = { keys: vi.fn(), del: vi.fn() };
  const realClient = CacheProvider.CLIENT;

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    CacheProvider.CLIENT = client as unknown as Redis;
    client.keys.mockReset().mockResolvedValue(['jobs:all', 'jobs:open']);
    client.del.mockReset().mockResolvedValue(1);
  });

  afterEach(() => {
    CacheProvider.CLIENT = realClient;
    vi.restoreAllMocks();
  });

  it('deletes every key that matches a pattern', async () => {
    await CacheProvider.invalidate('jobs:*');

    expect(client.keys).toHaveBeenCalledWith('jobs:*');
    expect(client.del).toHaveBeenCalledExactlyOnceWith('jobs:all', 'jobs:open');
  });

  it.each([
    ['keys', 'jobs:*'],
    ['del', 'jobs:*'],
    ['del', 'units:popular-cards'],
  ] as const)(
    'throws when Redis fails to run %s for %s',
    async (command, key) => {
      client[command].mockRejectedValue(new Error('redis down'));

      await expect(CacheProvider.invalidate(key)).rejects.toThrow('redis down');
    }
  );
});
