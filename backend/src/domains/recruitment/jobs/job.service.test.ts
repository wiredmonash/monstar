import JobService from './job.service';
import NotionProvider from './notion.gateway';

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
