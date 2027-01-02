import request from 'supertest';
import mongoose from 'mongoose';

import { Unit, UnitService } from '@domains/academics/units';
import { TokenProvider } from '@domains/identity/users';
import { accessTokenCookie } from '@shared/testing/helpers';

import { expectPublicUserFields } from '@shared/testing/helpers';

/**
 * Characterization tests for the v2 units API.
 *
 * These pin the CURRENT observable behaviour (status codes + response shapes)
 * so it stays constant through the TypeScript conversion. They intentionally
 * assert what the code does today, quirks included.
 */
describe('GET /api/v2/units (list all, admin only)', () => {
  it('returns all units for an admin (200)', async () => {
    const adminId = new mongoose.Types.ObjectId().toString();
    const res = await request(global.app)
      .get('/api/v2/units')
      .set('Cookie', accessTokenCookie(adminId, true));

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toHaveLength(11);
    expect(res.body[0]).toHaveProperty('unitCode');
  });

  it('returns 403 for a non-admin user', async () => {
    const userId = new mongoose.Types.ObjectId().toString();
    const res = await request(global.app)
      .get('/api/v2/units')
      .set('Cookie', accessTokenCookie(userId, false));

    expect(res.status).toBe(403);
  });

  it('returns 401 without authentication', async () => {
    const res = await request(global.app).get('/api/v2/units');

    expect(res.status).toBe(401);
  });
});

describe('GET /api/v2/units/popular', () => {
  it('returns up to 10 most-reviewed units', async () => {
    const res = await request(global.app).get('/api/v2/units/popular');

    expect(res.status).toBe(200);
    // 10 of the 11 fixture units. Only the first three have distinct counts
    expect(res.body).toHaveLength(10);
    expect(
      res.body.slice(0, 3).map((u: { unitCode: string }) => u.unitCode)
    ).toEqual(['acb1120', 'acb2420', 'fit2095']);
  });
});

describe('an unexpected error', () => {
  afterEach(() => vi.restoreAllMocks());

  it('answers 500 with a generic message and logs the detail', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(UnitService, 'fetchMostReviewed').mockRejectedValue(
      new Error('connect ECONNREFUSED db.internal:27017')
    );

    const res = await request(global.app).get('/api/v2/units/popular');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      success: false,
      message: 'Internal Server Error',
    });
    expect(log.mock.calls.flat().join('\n')).toContain('ECONNREFUSED');
  });

  // The CDN hands one stored response to every visitor
  it('sends the same cacheable response, without cookies, to everyone', async () => {
    const userId = new mongoose.Types.ObjectId();
    const refreshToken = 'plain-refresh-token';
    await mongoose.connection.collection('users').insertOne({
      _id: userId,
      username: 'visitor',
      email: 'v@example.com',
      admin: true,
      refreshToken: TokenProvider.hashRefreshToken(refreshToken),
      refreshTokenExpires: new Date(Date.now() + 60 * 60 * 1000),
    });
    const visitors = [
      '', // First visit: csurf wants to set its cookie
      '_csrf=secret',
      accessTokenCookie(userId),
      `_csrf=secret; refresh_token=${refreshToken}`,
      `_csrf=secret; refresh_token=${refreshToken}; ${accessTokenCookie(userId, true)}`,
    ];

    const responses = [];
    for (const cookie of visitors)
      responses.push(
        await request(global.app)
          .get('/api/v2/units/popular')
          .set('Cookie', cookie)
      );

    for (const res of responses) {
      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe(
        'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400'
      );
      expect(res.headers.vary ?? '').not.toMatch(/cookie|authorization|\*/i);
      expect(res.headers).not.toHaveProperty('set-cookie');
      expect(res.body).toEqual(responses[0].body);
    }
  });

  it('keeps a failure out of the CDN', async () => {
    vi.spyOn(UnitService, 'fetchMostReviewed').mockRejectedValueOnce(
      new Error('database down')
    );

    const res = await request(global.app).get('/api/v2/units/popular');

    expect(res.status).toBe(500);
    expect(res.headers).not.toHaveProperty('cache-control');
  });
});

describe('units for the unit cards', () => {
  it.each(['/api/v2/units/popular', '/api/v2/units/filter?limit=100'])(
    '%s sends what a card shows and leaves out the rest',
    async (url) => {
      const badges = {
        tags: ['most-reviews'],
        handbookYear: 2025,
        discontinued: true,
      };
      const averages = {
        avgContentRating: 4,
        avgFacultyRating: 4,
        avgRelevancyRating: 4,
      };
      await mongoose.connection.collection('units').updateMany(
        {},
        {
          $set: {
            ...badges,
            ...averages,
            description: 'long',
            requisites: { permission: true },
            assessments: [{ name: 'Exam', type: 'examination', weight: 100 }],
            elective: 'open',
            conditions: ['After 2 units'],
            aiOverview: { summary: 'long' },
            school: 'a school',
            academicOrg: 'an org',
            scaBand: '1',
            creditPoints: 6,
          },
        }
      );

      const res = await request(global.app).get(url);

      expect(res.status).toBe(200);
      const units = res.body.units ?? res.body;
      const unit = units.find(
        (u: { reviews: string[]; offerings?: object[] }) =>
          u.reviews.length && u.offerings?.length
      );
      expect(unit).toMatchObject({
        unitCode: expect.any(String),
        name: expect.any(String),
        avgOverallRating: expect.any(Number),
        creditPoints: 6,
        ...badges,
      });
      expect(unit.reviews[0]).toEqual(expect.any(String));
      expect(Object.keys(unit.offerings[0]).sort()).toEqual([
        'location',
        'period',
      ]);
      for (const field of [
        ...Object.keys(averages),
        'description',
        'requisites',
        'assessments',
        'elective',
        'conditions',
        'aiOverview',
        'school',
        'academicOrg',
        'scaBand',
      ])
        expect(unit).not.toHaveProperty(field);
    }
  );
});

describe('GET /api/v2/units/filter', () => {
  it('returns a paginated { units, total } payload by default', async () => {
    const res = await request(global.app).get('/api/v2/units/filter');

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('units');
    expect(res.body).toHaveProperty('total');
    expect(Array.isArray(res.body.units)).toBe(true);
    expect(res.body.units.length).toBeLessThanOrEqual(10);
    expect(res.body.total).toBe(11);
  });

  it('rejects an invalid sort option with 400', async () => {
    const res = await request(global.app).get(
      '/api/v2/units/filter?sort=Bogus'
    );

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });

  it('ignores operator-shaped query keys instead of running them', async () => {
    // qs would parse this to { campuses: { $ne: 'Peninsula' } } and filter on it
    const res = await request(global.app).get(
      '/api/v2/units/filter?campuses[$ne]=Peninsula'
    );

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(11);
  });

  it('filters by every value of a repeated query key', async () => {
    const res = await request(global.app).get(
      '/api/v2/units/filter?campuses=Peninsula&campuses=Malaysia'
    );

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(7);
  });

  it('needs one offering to match both the semester and the campus', async () => {
    const res = await request(global.app).get(
      '/api/v2/units/filter?semesters=First%20semester&campuses=Peninsula&hideNoOfferings=true&limit=100'
    );

    expect(res.status).toBe(200);
    for (const unit of res.body.units) {
      expect(unit.offerings).toContainEqual(
        expect.objectContaining({
          period: 'First semester',
          location: 'Peninsula',
        })
      );
    }
  });

  it('filters by year level', async () => {
    const res = await request(global.app).get(
      '/api/v2/units/filter?level=2&level=3&limit=100'
    );

    expect(res.status).toBe(200);
    const levels = new Set(
      res.body.units.map((u: { level: number }) => u.level)
    );
    expect([...levels].sort()).toEqual([2, 3]);
  });

  it.each([
    'limit=0',
    'limit=-1',
    'limit=abc',
    'limit=1.5',
    'limit=5&limit=6',
    'offset=-1',
    'offset=abc',
    'offset=1e300',
  ])('rejects %s with 400', async (query) => {
    const res = await request(global.app).get(`/api/v2/units/filter?${query}`);

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });

  it('returns at most 100 units, however many are asked for', async () => {
    const template = await Unit.findOne({ unitCode: 'fit2095' }).lean();
    await Unit.collection.insertMany(
      Array.from({ length: 100 }, (_, i) => ({
        ...template!,
        _id: new mongoose.Types.ObjectId(),
        unitCode: `tst${1000 + i}`,
      }))
    );

    const res = await request(global.app).get(
      '/api/v2/units/filter?limit=1000000'
    );

    expect(res.status).toBe(200);
    expect(res.body.units).toHaveLength(100);
    expect(res.body.total).toBe(111);
  });

  it('lists the units whose code starts with the search text first', async () => {
    const codes = async (query: string) => {
      const res = await request(global.app).get(
        `/api/v2/units/filter?limit=5&${query}`
      );
      expect(res.body.units[0]).not.toHaveProperty('startsWithSearch');
      return res.body.units.map((u: { unitCode: string }) => u.unitCode);
    };

    expect(await codes('search=ACC')).toEqual([
      'acc1100',
      'acb1020',
      'acb1120',
      'acb2120',
      'acb2220',
    ]);
    expect((await codes('search=ACC&sort=Most%20Reviews'))[0]).toBe('acb1120');
    expect((await codes('')).slice(0, 2)).toEqual(['acb1020', 'acb1120']);
  });

  it('matches search text literally and case-insensitively', async () => {
    const search = (text: string) =>
      request(global.app).get(
        `/api/v2/units/filter?search=${encodeURIComponent(text)}`
      );

    expect((await search('FIT')).body.total).toBe(3);
    // Regex syntax is plain text, so no unit matches it
    expect((await search('(')).status).toBe(404);
    expect((await search('FIT\0')).status).toBe(404);
  });
});

describe('GET /api/v2/units/reviewed-per-faculty', () => {
  it('counts what the "Has reviews" filter finds in each faculty', async () => {
    await Unit.updateOne({ unitCode: 'fit1049' }, { reviews: [] });

    const { status, body } = await request(global.app).get(
      '/api/v2/units/reviewed-per-faculty'
    );

    expect(status).toBe(200);
    expect(body).toMatchObject({
      'Business and Economics': 7,
      'Information Technology': 2,
    });
    for (const faculty of [
      'Business and Economics',
      'Information Technology',
    ]) {
      const filtered = await request(global.app)
        .get('/api/v2/units/filter')
        .query({ faculty, showReviewed: 'true' });
      expect(filtered.body.total).toBe(body[faculty]);
    }
  });
});

describe('GET /api/v2/units/electives', () => {
  it('sends the electives that are taught, and only what the page shows', async () => {
    const mark = {
      elective: 'open',
      conditions: ['Beginners only'],
      assessments: [
        {
          name: 'Final exam',
          type: 'examination',
          weight: 100,
          hurdle: null,
          offerings: null,
        },
      ],
    };
    await Unit.collection.updateOne(
      { unitCode: 'fit2095' },
      { $set: { ...mark, betterHandbookRatings: [5] } }
    );
    await Unit.collection.updateOne(
      { unitCode: 'fit1049' },
      { $set: { ...mark, offerings: null } }
    );

    const res = await request(global.app).get('/api/v2/units/electives');

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      {
        ...mark,
        unitCode: 'fit2095',
        name: 'Full stack development',
        level: 2,
        creditPoints: 6,
        school: 'Faculty of Information Technology',
        academicOrg: 'Faculty of Information Technology',
        offerings: [{ location: 'Clayton', period: 'Second semester' }],
        reviewCount: 3,
        overallRating: 2.5,
      },
    ]);
  });
});

describe('GET /api/v2/units/new', () => {
  it("sends this year's new units and takeovers, and last year's no longer", async () => {
    const year = new Date().getFullYear();
    const from = ['fit1008'];
    const marks = {
      fit2095: { newIn: year },
      fit1049: { newIn: year - 1 },
      acb2420: { newIn: null, tookOver: { year, from } },
      acb3120: { newIn: null, tookOver: { year: year - 1, from } },
    };
    for (const [unitCode, mark] of Object.entries(marks)) {
      await Unit.collection.updateOne({ unitCode }, { $set: mark });
    }

    const res = await request(global.app).get('/api/v2/units/new');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body).toEqual(
      expect.arrayContaining([
        {
          unitCode: 'fit2095',
          name: 'Full stack development',
          level: 2,
          school: 'Faculty of Information Technology',
          newIn: year,
          offerings: [{ location: 'Clayton', period: 'Second semester' }],
        },
        {
          unitCode: 'acb2420',
          name: 'Accounting information systems',
          level: 2,
          school: 'Faculty of Business and Economics',
          newIn: null,
          tookOver: { year, from },
          offerings: [{ location: 'Peninsula', period: 'Second semester' }],
        },
      ])
    );
  });
});

describe('GET /api/v2/units/:unitCode', () => {
  it('returns a single unit by code', async () => {
    const res = await request(global.app).get('/api/v2/units/acb2420');

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('unitCode', 'acb2420');
  });

  it('returns 404 for an unknown unit code', async () => {
    const res = await request(global.app).get('/api/v2/units/zzz9999');

    expect(res.status).toBe(404);
  });

  it('populates review authors with public profile fields only', async () => {
    const res = await request(global.app).get(
      '/api/v2/units/acb1120?populateReviews=true&populateReviewsAuthor=true'
    );

    expect(res.status).toBe(200);
    const authors = res.body.reviews
      .map((review: { author?: unknown }) => review.author)
      .filter(Boolean);
    expect(authors.length).toBeGreaterThan(0);
    for (const author of authors) expectPublicUserFields(author);
  });

  it('sends review ids only when populateReviews is false', async () => {
    const res = await request(global.app).get(
      '/api/v2/units/acb1120?populateReviews=false&populateReviewsAuthor=false'
    );

    expect(res.status).toBe(200);
    expect(res.body.reviews).toHaveLength(7);
    for (const review of res.body.reviews)
      expect(review).toEqual(expect.any(String));
  });
});

describe('GET /api/v2/units/:unitCode/required-by', () => {
  it('returns an array of units requiring the given unit', async () => {
    const res = await request(global.app).get(
      '/api/v2/units/acb2420/required-by'
    );

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('sends the code and name of each unit and nothing else', async () => {
    const res = await request(global.app).get(
      '/api/v2/units/acb1120/required-by'
    );

    expect(res.status).toBe(200);
    expect(
      res.body.map((u: { unitCode: string }) => u.unitCode).sort()
    ).toEqual(['acb2120', 'acb2220', 'acb2420']);
    for (const unit of res.body)
      expect(Object.keys(unit).sort()).toEqual(['_id', 'name', 'unitCode']);
  });

  it('returns 404 for an unknown unit code', async () => {
    const res = await request(global.app).get(
      '/api/v2/units/zzz9999/required-by'
    );

    expect(res.status).toBe(404);
  });
});
