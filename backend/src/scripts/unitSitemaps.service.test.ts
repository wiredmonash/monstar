import mongoose from 'mongoose';

import { Review } from '@domains/academics/reviews';
import { Unit } from '@domains/academics/units';

import { buildUnitSitemaps } from './unitSitemaps';

const addUnit = (unitCode: string, fields: Record<string, unknown> = {}) =>
  mongoose.connection
    .collection('units')
    .insertOne({ unitCode, name: unitCode, reviews: [], ...fields });

const entryOf = (xml: string, unitCode: string) =>
  xml
    .split('  <url>\n')
    .find((entry) => entry.includes(`/unit/${unitCode}</loc>`));

describe(buildUnitSitemaps.name, () => {
  it('should date a unit by its newest review', async () => {
    await addUnit('psy1011');
    const unit = (await Unit.findOne({ unitCode: 'acb1120' }).lean())!;
    const newest = (await Review.findOne({ unit: unit._id })
      .sort('-createdAt')
      .lean())!;
    await Review.findByIdAndUpdate(newest._id, { $inc: { likes: 1 } });

    const sitemaps = await buildUnitSitemaps();

    expect(entryOf(sitemaps['sitemap-units-a-f.xml'], 'acb1120')).toContain(
      `<lastmod>${newest.createdAt.toISOString().split('T')[0]}</lastmod>`
    );
  });

  it('should use the handbook change when that is the later date', async () => {
    await addUnit('psy1011', { handbookChangedAt: new Date('2026-06-02') });
    await Unit.updateOne(
      { unitCode: 'acb1120' },
      { handbookChangedAt: new Date('2099-06-02') }
    );
    await Unit.updateOne(
      { unitCode: 'fit1049' },
      { handbookChangedAt: new Date('2001-06-02') }
    );

    const sitemaps = await buildUnitSitemaps();

    const aToF = sitemaps['sitemap-units-a-f.xml'];
    expect(entryOf(aToF, 'acb1120')).toContain('<lastmod>2099-06-02</lastmod>');
    expect(entryOf(aToF, 'fit1049')).not.toContain('2001-06-02');
    expect(entryOf(sitemaps['sitemap-units-n-z.xml'], 'psy1011')).toContain(
      '<lastmod>2026-06-02</lastmod>'
    );
  });

  it('should list a unit with neither date by its address alone', async () => {
    await addUnit('psy1011');

    const sitemaps = await buildUnitSitemaps();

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
    await expect(buildUnitSitemaps()).rejects.toThrow('sitemap-units-n-z.xml');

    await Unit.deleteMany({});
    await expect(buildUnitSitemaps()).rejects.toThrow('has no units');
  });
});
