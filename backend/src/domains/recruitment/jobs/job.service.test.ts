import type { Redis } from '@upstash/redis';

import CacheProvider from '@infrastructure/cache/cache';

import JobRepository from './job.repository';
import JobService from './job.service';
import NotionProvider from './notion.gateway';
import type { Job } from './job.types';

describe(JobService.name, () => {
  describe(JobService.getDateKey.name, () => {
    it('should give the Melbourne calendar date as YYYY-MM-DD', () => {
      // Melbourne midnight is 13:00 UTC in summer and 14:00 UTC in winter
      expect(JobService.getDateKey('2026-01-01T12:59:59Z')).toEqual(
        '2026-01-01'
      );
      expect(JobService.getDateKey('2026-01-01T13:00:00Z')).toEqual(
        '2026-01-02'
      );
      expect(JobService.getDateKey('2026-06-30T13:59:59Z')).toEqual(
        '2026-06-30'
      );
      expect(JobService.getDateKey('2026-06-30T14:00:00Z')).toEqual(
        '2026-07-01'
      );
    });

    it('should give null for an invalid date', () => {
      expect(JobService.getDateKey('not a date')).toBeNull();
    });
  });

  describe('job lists while Notion returns no jobs', () => {
    const client = CacheProvider.CLIENT;
    afterEach(() => {
      CacheProvider.CLIENT = client;
      vi.restoreAllMocks();
    });

    it.each([
      ['fetchByStatus', () => JobService.fetchByStatus('OPEN')],
      ['fetchByRoleType', () => JobService.fetchByRoleType('IT')],
    ])('should not cache the empty list in %s', async (_name, fetchJobs) => {
      // arrange
      const cache = new Map<string, unknown>();
      CacheProvider.CLIENT = {
        get: async (key: string) => cache.get(key) ?? null,
        setex: async (key: string, _ttl: number, value: string) =>
          cache.set(key, JSON.parse(value)),
      } as unknown as Redis;
      const job = {
        notionId: '1',
        Status: 'OPEN',
        'Role Type': ['IT'],
      } as unknown as Job;
      vi.spyOn(JobRepository, 'findAll')
        .mockResolvedValueOnce([])
        .mockResolvedValue([job]);

      // act + assert
      expect(await fetchJobs()).toEqual([]);
      expect(await fetchJobs()).toHaveLength(1);
    });
  });
});

describe(NotionProvider.name, () => {
  const once = (value: object) => ({ value });
  const twice = (value: object) => ({ value: { value, role: 'reader' } });

  beforeEach(() => NotionProvider.clearMetaCache());
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['once', once],
    ['twice', twice],
  ])('should read the jobs when Notion wraps records %s', async (_, wrap) => {
    const answers: Record<string, object> = {
      loadPageChunk: {
        recordMap: {
          block: {
            page: wrap({ id: 'page', type: 'page' }),
            table: wrap({
              id: 'table',
              type: 'collection_view',
              collection_id: 'jobs',
              view_ids: ['view'],
              space_id: 'space',
            }),
          },
          collection: {
            jobs: wrap({ schema: { a: { type: 'title', name: 'Role' } } }),
          },
        },
      },
      queryCollection: {
        result: {
          reducerResults: { collection_group_results: { blockIds: ['job'] } },
        },
        recordMap: {
          block: { job: wrap({ id: 'job', properties: { a: [['Tutor']] } }) },
        },
      },
    };
    vi.stubGlobal('fetch', async (url: string) =>
      Response.json(answers[url.split('/').pop()!])
    );

    expect(await NotionProvider.fetchDatabase('0'.repeat(32))).toEqual([
      { notionId: 'job', Role: 'Tutor' },
    ]);
  });
});
