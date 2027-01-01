import request from 'supertest';

import { Review } from '@domains/academics/reviews';
import { Unit } from '@domains/academics/units';
import CacheProvider from '@infrastructure/cache/cache';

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

const savedRatings = async () =>
  Object.fromEntries(
    (await Unit.find({ betterHandbookRatings: { $exists: true } })).map(
      (saved) => [saved.unitCode, saved.betterHandbookRatings]
    )
  );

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

  it('leaves out a review that is also on MonSTAR with small changes', async () => {
    const ours = (await Review.findOne({
      unit: (await Unit.findOne({ unitCode: 'fit2095' }))!._id,
    }))!;
    const copy = `From MonSTAR: ${ours.description.toUpperCase().replaceAll(' ', '\r\n- ')} And one more sentence.`;
    answerWith([
      unit('FIT2095', [{ ...review, text: copy }, review]),
      unit('FIT1049', [{ ...review, text: copy }]),
    ]);

    const res = await load();

    expect(res.body).toEqual([
      { ...review, unitCode: 'FIT2095' },
      { ...review, text: copy, unitCode: 'FIT1049' },
    ]);
    expect(await savedRatings()).toEqual({ fit2095: [4], fit1049: [4] });
  });

  it('forgets the ratings of a unit that has no review there any more', async () => {
    answerWith([unit('FIT2095', [review]), unit('FIT1049', [review])]);
    await load();
    answerWith([unit('FIT1049', [review])]);
    await load();

    expect(await savedRatings()).toEqual({ fit1049: [4] });
  });

  it('asks for nothing without a key, and keeps the saved ratings', async () => {
    answerWith([unit('FIT2095', [review])]);
    await load();
    vi.stubEnv('BETTER_HANDBOOK_API_KEY', '');
    const fetchStub = answerWith([]);

    const res = await load();

    expect(res.body).toEqual([]);
    expect(fetchStub).not.toHaveBeenCalled();
    expect(await savedRatings()).toEqual({ fit2095: [4] });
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

describe('a unit with reviews on The Better Handbook', () => {
  const rated = (...ratings: number[]) =>
    ratings.map((overallRating, id) => ({ ...review, id, overallRating }));

  const codes = async (query: string) => {
    const res = await request(global.app).get(
      `/api/v2/units/filter?limit=100&${query}`
    );
    return (res.body.units ?? []).map(
      (listed: { unitCode: string }) => listed.unitCode
    );
  };

  beforeEach(async () => {
    vi.stubEnv('BETTER_HANDBOOK_API_KEY', 'test-key');
    await Unit.updateOne(
      { unitCode: 'mon2750' },
      { reviews: [], avgOverallRating: 0 }
    );
    answerWith([
      unit('FIT1049', rated(5, 5, 5, 5, 5, 5, 5)),
      unit('ACC1100', rated(1)),
      unit('MON2750', rated(3)),
    ]);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('is sorted by the reviews and ratings of both sites', async () => {
    await load();

    expect((await codes('sort=Most%20Reviews')).slice(0, 2)).toEqual([
      'fit1049',
      'acb1120',
    ]);
    expect((await codes('sort=Highest%20Overall')).slice(0, 4)).toEqual([
      'fit1049',
      'fit5145',
      'mon2750',
      'acc1100',
    ]);
    const popular = await request(global.app).get('/api/v2/units/popular');
    expect(popular.body[0].unitCode).toBe('fit1049');
  });

  it('counts as reviewed when MonSTAR itself has no review of it', async () => {
    expect(await codes('showUnreviewed=true')).toEqual(['mon2750']);

    await load();

    expect(await codes('showUnreviewed=true')).toEqual([]);
    expect(await codes('showReviewed=true')).toContain('mon2750');
  });

  it('gets the tag for the most reviews, also on the home page', async () => {
    const invalidate = vi.spyOn(CacheProvider, 'invalidate');

    await load();
    const [tagged, ...others] = await Unit.find({ tags: 'most-reviews' });
    expect([tagged.unitCode, others]).toEqual(['fit1049', []]);
    expect(invalidate).toHaveBeenCalledWith('units:popular-cards');

    invalidate.mockClear();
    await load();
    expect(invalidate).not.toHaveBeenCalled();
  });
});
