import mongoose from 'mongoose';
import request from 'supertest';

import { accessTokenCookie } from '@shared/testing/helpers';

import Unit from './unit.model';

const RULE = 'A minimum WAM of 70';

describe('Written rules', () => {
  // They are long, and only the course planner shows them
  it('are in no response that lists or shows units', async () => {
    const { matchedCount } = await Unit.updateMany(
      {},
      {
        $set: {
          // As a whole, like the sync does, because some units have null here
          requisites: {
            written: [RULE],
            prerequisites: [{ NumReq: 1, units: ['ACB1120'] }],
          },
        },
      }
    );
    expect(matchedCount).toBe(11);

    const admin = accessTokenCookie(
      new mongoose.Types.ObjectId().toString(),
      true
    );
    for (const path of [
      '',
      '/popular',
      '/filter',
      '/acb1120',
      '/acb1120?populateReviews=true',
      '/acb1120/required-by',
    ]) {
      const res = await request(global.app)
        .get(`/api/v2/units${path}`)
        .set('Cookie', admin);
      expect(res.status, path).toBe(200);
      expect(res.text.toLowerCase(), path).toContain('acb1120');
      expect(res.text, path).not.toContain('"written"');
      expect(res.text, path).not.toContain(RULE);
    }
  });

  it('survive saving a unit that was read without them', async () => {
    await Unit.updateOne(
      { unitCode: 'acb2420' },
      { $set: { 'requisites.written': [RULE] } }
    );

    const unit = (await Unit.findOne({ unitCode: 'acb2420' }))!;
    unit.requisites!.cpRequired = 12;
    await unit.save();

    const { requisites } = (await Unit.findOne(
      { unitCode: 'acb2420' },
      'requisites'
    ).lean())!;
    expect(requisites!.written).toEqual([RULE]);
    expect(requisites!.cpRequired).toBe(12);
  });

  it('do not get in the way of saving a unit with null requisites', async () => {
    const unit = (await Unit.findOne({ unitCode: 'acb1120' }))!;
    unit.name = 'Renamed';
    await unit.save();

    const saved = (await Unit.findOne({ unitCode: 'acb1120' }).lean())!;
    expect(saved.name).toBe('Renamed');
    expect(saved.requisites).toBeNull();
  });
});
