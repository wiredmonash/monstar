import mongoose from 'mongoose';

import { Review } from '@domains/academics/reviews';
import { Unit } from '@domains/academics/units';

import { buildUnitSitemaps } from './unitSitemaps';

/** The fixtures have no unit from N to Z, so each test adds one */
const addUnit = (unitCode: string, fields: Record<string, unknown> = {}) =>
  mongoose.connection
    .collection('units')
    .insertOne({ unitCode, name: unitCode, reviews: [], ...fields });

/** The <url> block of a unit */
const entryOf = (xml: string, unitCode: string) =>
  xml
    .split('  <url>\n')
    .find((entry) => entry.includes(`/unit/${unitCode}</loc>`));

describe(buildUnitSitemaps.name, () => {
  it('should date a unit by its newest review', async () => {
    // arrange
    await addUnit('psy1011');
    const unit = (await Unit.findOne({ unitCode: 'acb1120' }).lean())!;
    const newest = (await Review.findOne({ unit: unit._id })
      .sort('-createdAt')
      .lean())!;
    // A like moves updatedAt, which must not count as a new date
    await Review.findByIdAndUpdate(newest._id, { $inc: { likes: 1 } });
    // act
    const sitemaps = await buildUnitSitemaps();
    // assert
    expect(entryOf(sitemaps['sitemap-units-a-f.xml'], 'acb1120')).toContain(
      `<lastmod>${newest.createdAt.toISOString().split('T')[0]}</lastmod>`
    );
  });

  it('should use the handbook change when that is the later date', async () => {
    // arrange
    await addUnit('psy1011', { handbookChangedAt: new Date('2026-06-02') });
    await Unit.updateOne(
      { unitCode: 'acb1120' },
      { handbookChangedAt: new Date('2099-06-02') }
    );
    await Unit.updateOne(
      { unitCode: 'fit1049' },
      { handbookChangedAt: new Date('2001-06-02') }
    );
    // act
    const sitemaps = await buildUnitSitemaps();
    // assert
    const aToF = sitemaps['sitemap-units-a-f.xml'];
    expect(entryOf(aToF, 'acb1120')).toContain('<lastmod>2099-06-02</lastmod>');
    expect(entryOf(aToF, 'fit1049')).not.toContain('2001-06-02');
    expect(entryOf(sitemaps['sitemap-units-n-z.xml'], 'psy1011')).toContain(
      '<lastmod>2026-06-02</lastmod>'
    );
  });

  it('should list a unit with neither date by its address alone', async () => {
    // arrange
    await addUnit('psy1011');
    // act
    const sitemaps = await buildUnitSitemaps();
    // assert
    expect(sitemaps['sitemap-units-n-z.xml']).toBe(
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        '  <url>\n' +
        '    <loc>https://monstar.wired.org.au/unit/psy1011</loc>\n' +
        '  </url>\n' +
        '</urlset>'
    );
  });

  it('should refuse to build a sitemap without units', async () => {
    // The fixtures have no unit from N to Z
    await expect(buildUnitSitemaps()).rejects.toThrow('sitemap-units-n-z.xml');

    await Unit.deleteMany({});
    await expect(buildUnitSitemaps()).rejects.toThrow('has no units');
  });
});
