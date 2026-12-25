import request from 'supertest';

import { Unit } from '@domains/academics/units';

const get = (path: string) => request(global.app).get(`/api/v2/units/${path}`);

const CACHED = (fresh: number, stale: number) =>
  `public, max-age=0, s-maxage=${fresh}, stale-while-revalidate=${stale}`;

describe('GET /api/v2/units/index', () => {
  it('lists every unit in _id order, with the offerings of each', async () => {
    const units = await Unit.find().sort({ _id: 1 }).lean();
    const { status, body } = await get('index');

    expect(status).toBe(200);
    expect(body.codes).toEqual(units.map((unit) => unit.unitCode));
    expect(body.names).toEqual(units.map((unit) => unit.name));
    expect(body.levels).toEqual(units.map((unit) => unit.level));
    units.forEach((unit, i) => {
      expect(body.schools[body.school[i]]).toBe(unit.school);
      const set: number[] = body.offerings[body.offering[i]];
      const pairs = new Set<string>();
      for (let j = 0; j < set.length; j += 2)
        pairs.add(`${body.periods[set[j]]} at ${body.locations[set[j + 1]]}`);
      expect(pairs).toEqual(
        new Set(unit.offerings.map((o) => `${o.period} at ${o.location}`))
      );
    });
  });

  it('tells units without offerings and discontinued ones apart', async () => {
    await Unit.updateOne(
      { unitCode: 'acb2420' },
      { offerings: null, discontinued: true, handbookYear: 2024 }
    );
    const { body } = await get('index');
    const i = body.codes.indexOf('acb2420');

    expect(body.offerings[body.offering[i]]).toBeNull();
    expect(body.discontinued).toEqual([i]);
    expect(body.years[i]).toBe(2024);
  });

  it('sends handbook fields only', async () => {
    const { body } = await get('index');

    expect(Object.keys(body).sort()).toEqual([
      'codes',
      'discontinued',
      'levels',
      'locations',
      'names',
      'offering',
      'offerings',
      'periods',
      'school',
      'schools',
      'years',
    ]);
  });
});

describe('GET /api/v2/units/live', () => {
  it('sends the review count, average and tags of units that have any', async () => {
    await Unit.updateMany({}, { reviews: [], avgOverallRating: 0, tags: [] });
    await Unit.updateOne(
      { unitCode: 'acb2420' },
      {
        reviews: ['64b000000000000000000001', '64b000000000000000000002'],
        avgOverallRating: 3.5,
      }
    );
    await Unit.updateOne({ unitCode: 'acb1120' }, { tags: ['wam-booster'] });

    const { status, body } = await get('live');

    expect(status).toBe(200);
    expect(body).toEqual({
      acb2420: [2, 3.5, []],
      acb1120: [0, 0, ['wam-booster']],
    });
  });
});

it.each([
  ['index', CACHED(3600, 86400)],
  ['live', CACHED(60, 240)],
])(
  'lets the CDN keep /units/%s, which it does only without a cookie',
  async (path, cacheControl) => {
    const { headers } = await get(path);

    expect(headers['cache-control']).toBe(cacheControl);
    expect(headers['set-cookie']).toBeUndefined();
  }
);
