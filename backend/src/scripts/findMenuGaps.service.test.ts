import fs from 'fs';

import type { ScrapedUnit } from '@domains/academics/units';

import { findMenuGaps } from './findMenuGaps';

const DATA = new URL(
  '../docs/sample-data/processed_units.json',
  import.meta.url
);

describe(findMenuGaps.name, () => {
  it('should find every period and campus of the committed data in the menus', async () => {
    const units = JSON.parse(fs.readFileSync(DATA, 'utf-8'));
    expect(Object.keys(units).length).toBeGreaterThan(1000);
    // A name listed here is new in the data: add it to the frontend's enums.ts
    expect(await findMenuGaps(units)).toEqual([]);
  });

  it('should name each new period and campus once', async () => {
    const offering = { location: 'Moon', mode: '', name: '', period: 'Term 9' };
    const unit = {
      offerings: [
        offering,
        offering,
        { ...offering, location: 'Clayton', period: 'First semester' },
      ],
    } as ScrapedUnit;
    const withoutOfferings = { offerings: null } as ScrapedUnit;
    expect(
      await findMenuGaps({ FIT1045: unit, FIT1008: withoutOfferings })
    ).toEqual(['Teaching period: Term 9', 'Campus: Moon']);
  });
});
