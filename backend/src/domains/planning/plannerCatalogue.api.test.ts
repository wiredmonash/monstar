import { Types } from 'mongoose';
import request from 'supertest';

import { Unit } from '@domains/academics/units';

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

describe('GET /api/v2/planning/units', () => {
  it('sends every unit, reduced to what the planner checks', async () => {
    await Unit.create({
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
        prerequisites: [{ NumReq: 2, units: ['FIT1045', 'ATS1…'] }],
        corequisites: [{ NumReq: 1, units: ['FIT1047'] }],
        cpRequired: 48,
      },
    });
    await Unit.create({
      ...base,
      unitCode: 'zzz1002',
      name: 'Plain',
      discontinued: true,
    });

    const res = await request(global.app).get('/api/v2/planning/units');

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
      prerequisites: [{ need: 2, units: ['FIT1045', 'ATS1…'] }],
      corequisites: [{ need: 1, units: ['FIT1047'] }],
      prohibitions: ['ZZZ1002'],
      cpRequired: 48,
      permission: true,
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
    const res = await request(global.app).get('/api/v2/planning/units');

    expect(res.headers['cache-control']).toContain('s-maxage=');
    expect(res.headers['set-cookie']).toBeUndefined();
  });
});
