import { Types } from 'mongoose';
import request from 'supertest';

import Unit from './unit.model';

const base = {
  level: 1,
  creditPoints: 6,
  school: 'Faculty of Information Technology',
  academicOrg: 'Faculty of Information Technology',
  scaBand: '2',
};
const offering = (period: string, location: string) => ({
  period,
  location,
  mode: 'On-campus',
  name: 'S1-01',
});

describe('GET /api/v2/units/planner', () => {
  it('sends every unit, reduced to what the planner checks', async () => {
    await Unit.create(
      {
        ...base,
        unitCode: 'zzz1001',
        name: 'Ruled',
        description: 'Not sent',
        handbookYear: 2027,
        avgOverallRating: 4.25,
        reviews: [new Types.ObjectId(), new Types.ObjectId()],
        offerings: [
          offering('First semester', 'Clayton'),
          offering('First semester', 'Clayton'),
          offering('First semester', 'Malaysia'),
          offering('Winter semester', 'Clayton'),
        ],
        requisites: {
          permission: true,
          prohibitions: ['ZZZ1002'],
          prerequisites: [
            { NumReq: 2, units: ['FIT1045', 'ATS1…'] },
            { NumReq: 1, units: ['FIT1008'], loosened: true },
          ],
          corequisites: [{ NumReq: 1, units: ['FIT1047'] }],
          cpRequired: 48,
          written: ['A minimum WAM of 70'],
        },
      },
      { ...base, unitCode: 'zzz1002', name: 'Plain', discontinued: true }
    );

    const res = await request(global.app).get('/api/v2/units/planner');

    expect(res.status).toBe(200);
    expect(res.body.year).toBe(2027);
    expect(res.body.units).toHaveLength(await Unit.countDocuments());
    const sent = (code: string) =>
      res.body.units.find((unit: { code: string }) => unit.code === code);
    expect(sent('ZZZ1001')).toEqual({
      code: 'ZZZ1001',
      name: 'Ruled',
      creditPoints: 6,
      offerings: {
        'First semester': ['Clayton', 'Malaysia'],
        'Winter semester': ['Clayton'],
      },
      prerequisites: [
        { need: 2, units: ['FIT1045', 'ATS1…'] },
        { need: 1, units: ['FIT1008'], loosened: true },
      ],
      corequisites: [{ need: 1, units: ['FIT1047'] }],
      prohibitions: ['ZZZ1002'],
      cpRequired: 48,
      permission: true,
      written: true, // the text itself is not sent
      rating: 4.3,
      reviews: 2,
    });
    expect(sent('ZZZ1002')).toEqual({
      code: 'ZZZ1002',
      name: 'Plain',
      creditPoints: 6,
      discontinued: true,
    });
  });

  it('can be stored by the CDN', async () => {
    const res = await request(global.app).get('/api/v2/units/planner');

    expect(res.headers['cache-control']).toContain('s-maxage=');
    expect(res.headers['set-cookie']).toBeUndefined();
  });
});

describe('GET /api/v2/units/planner/:unitCode/written-rules', () => {
  const get = (code: string) =>
    request(global.app).get(`/api/v2/units/planner/${code}/written-rules`);

  it('sends the text, in a response the CDN can store', async () => {
    const written = ['A minimum WAM of 70', '<b>Ask</b> first'];
    await Unit.create({
      ...base,
      unitCode: 'zzz1001',
      name: 'Ruled',
      requisites: { written },
    });

    const res = await get('ZZZ1001');

    expect(res.status).toBe(200);
    expect(res.body).toEqual(written);
    expect(res.headers['cache-control']).toContain('s-maxage=');
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('sends an empty list for a unit without any, and 404 for no unit', async () => {
    await Unit.create({ ...base, unitCode: 'zzz1002', name: 'Plain' });

    expect((await get('ZZZ1002')).body).toEqual([]);
    const missing = await get('ZZZ9999');
    expect(missing.status).toBe(404);
    expect(missing.headers['cache-control'] ?? '').not.toContain('s-maxage');
  });
});
