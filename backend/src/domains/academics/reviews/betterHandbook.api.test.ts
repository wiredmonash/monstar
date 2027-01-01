import request from 'supertest';

const review = {
  id: 25,
  title: 'Challenging but useful',
  text: 'Start the assignments early.',
  yearCompleted: 2024,
  overallRating: 4,
  teachingRating: 4,
  contentRating: 3,
  difficultyRating: 5,
  workloadRating: 4,
  createdAt: '2025-04-22T03:12:45.123Z',
};
const unit = (code: string, reviews: unknown[] = []) => ({ code, reviews });

const answerWith = (...pages: object[][]) => {
  const fetchStub = vi.fn(async (url: string, _init?: RequestInit) => {
    const page = Number(new URL(url).searchParams.get('page'));
    return Response.json({ units: pages[page - 1] });
  });
  vi.stubGlobal('fetch', fetchStub);
  return fetchStub;
};

const load = () => request(global.app).get('/api/v2/reviews/better-handbook');

describe('GET /api/v2/reviews/better-handbook', () => {
  beforeEach(() => vi.stubEnv('BETTER_HANDBOOK_API_KEY', 'test-key'));
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sends the reviews of every reviewed unit, for the CDN to keep', async () => {
    const fullPage = Array.from({ length: 36 }, (_, id) =>
      unit(`FIT${1000 + id}`, [{ ...review, id }])
    );
    const lastPage = [unit('LAW2101', [review]), unit('LAW3111')];
    const fetchStub = answerWith(fullPage, lastPage);

    const res = await load();

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(37);
    expect(res.body[36]).toEqual({ ...review, unitCode: 'LAW2101' });
    expect(res.headers['cache-control']).toContain('s-maxage=86400');
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(fetchStub).toHaveBeenCalledTimes(2);
    const [url, init] = fetchStub.mock.calls[0];
    expect(url).toContain('university=monash-university&sortBy=reviews');
    expect(init!.headers).toEqual({ Authorization: 'Bearer test-key' });
  });

  it('passes on nothing the card does not show, such as a name', async () => {
    answerWith([unit('FIT2004', [{ ...review, author: 'Sam', likes: 3 }])]);

    const res = await load();

    expect(res.body).toEqual([{ ...review, unitCode: 'FIT2004' }]);
  });

  it.each(
    Object.entries({
      id: '25"><script>',
      title: null,
      text: 'a'.repeat(5001),
      yearCompleted: '2024',
      overallRating: 4.5,
      difficultyRating: 0,
      workloadRating: 6,
      createdAt: 'yesterday',
    })
  )(
    'leaves out a review with a wrong %s, and keeps the next',
    async (field, value) => {
      answerWith([
        unit('FIT2004', [{ ...review, [field]: value }, null, review]),
      ]);

      const res = await load();

      expect(res.body).toEqual([{ ...review, unitCode: 'FIT2004' }]);
    }
  );

  it('asks for nothing without a key', async () => {
    vi.stubEnv('BETTER_HANDBOOK_API_KEY', '');
    const fetchStub = answerWith([unit('FIT2004', [review])]);

    const res = await load();

    expect(res.body).toEqual([]);
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it.each([403, 500])(
    'answers 500, uncached, when the other site answers %i',
    async (status) => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.stubGlobal('fetch', async () => new Response('{}', { status }));

      const res = await load();

      expect(res.status).toBe(500);
      expect(res.headers['cache-control']).toBeUndefined();
    }
  );
});
