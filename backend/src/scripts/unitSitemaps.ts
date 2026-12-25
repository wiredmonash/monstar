import { Review } from '@domains/academics/reviews';
import { Unit } from '@domains/academics/units';

const BASE_URL = 'https://monstar.wired.org.au';

// Unit pages are split across sitemaps by the first letter of the unit code
const SITEMAPS = [
  { file: 'sitemap-units-a-f.xml', pattern: /^[a-f]/i },
  { file: 'sitemap-units-g-m.xml', pattern: /^[g-m]/i },
  { file: 'sitemap-units-n-z.xml', pattern: /^[n-z]/i },
];

/**
 * The unit sitemaps, keyed by file name. A unit's `lastmod` is the date of its
 * newest review or of its last handbook change, whichever is later, and is left
 * out when neither is known: search engines ignore dates that they catch lying.
 *
 * Throws if a sitemap would have no units, because then the database is wrong.
 */
export async function buildUnitSitemaps(): Promise<Record<string, string>> {
  const units = await Unit.find({}, 'unitCode handbookChangedAt')
    .sort('unitCode')
    .lean();

  // Not updatedAt, which also moves when someone likes a review
  const newestReviews = await Review.aggregate<{
    _id: unknown;
    date: Date | null;
  }>([{ $group: { _id: '$unit', date: { $max: '$createdAt' } } }]);
  const reviewedAt = new Map(
    newestReviews.map(({ _id, date }) => [String(_id), date])
  );

  const urlOf = (unit: (typeof units)[number]) => {
    const lastmod = Math.max(
      Number(reviewedAt.get(String(unit._id)) ?? 0),
      Number(unit.handbookChangedAt ?? 0)
    );
    return (
      '  <url>\n' +
      `    <loc>${BASE_URL}/unit/${unit.unitCode.toLowerCase()}</loc>\n` +
      (lastmod
        ? `    <lastmod>${new Date(lastmod).toISOString().split('T')[0]}</lastmod>\n`
        : '') +
      '  </url>\n'
    );
  };

  return Object.fromEntries(
    SITEMAPS.map(({ file, pattern }) => {
      const urls = units.filter((unit) => pattern.test(unit.unitCode));
      if (urls.length === 0)
        throw new Error(`The database has no units for ${file}`);

      return [
        file,
        '<?xml version="1.0" encoding="UTF-8"?>\n' +
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
          urls.map(urlOf).join('') +
          '</urlset>',
      ];
    })
  );
}
