import { IUnitDeeplyPopulated } from '../unit.schema';
import { unitJsonLd } from './unit-json-ld';

const unit = (reviews: unknown[]) =>
  ({
    unitCode: 'fit1045',
    name: 'Introduction to programming',
    description: 'Learn Python.',
    avgOverallRating: 4.25,
    reviews,
  }) as IUnitDeeplyPopulated;

describe('unitJsonLd', () => {
  it('describes the unit as a Course with its rating and reviews', () => {
    const data = unitJsonLd(
      unit([
        {
          title: 'Great',
          description: 'Loved it',
          overallRating: 4.5,
          createdAt: '2026-03-02T10:00:00.000Z',
          author: { username: 'jdoe' },
        },
        {
          title: 'Fine',
          description: 'It was fine',
          overallRating: 4,
          createdAt: '2026-04-02T10:00:00.000Z',
          author: null,
        },
      ]),
      'https://monstar.wired.org.au/unit/fit1045'
    );

    expect(data['@type']).toBe('Course');
    expect(data.name).toBe('FIT1045 - Introduction to programming');
    expect(data.aggregateRating).toEqual({
      '@type': 'AggregateRating',
      ratingValue: 4.3,
      bestRating: 5,
      worstRating: 0,
      reviewCount: 2,
    });
    expect(data.review?.[0]).toEqual({
      '@type': 'Review',
      name: 'Great',
      reviewBody: 'Loved it',
      datePublished: '2026-03-02',
      author: { '@type': 'Person', name: 'Anonymous' },
      reviewRating: {
        '@type': 'Rating',
        ratingValue: 4.5,
        bestRating: 5,
        worstRating: 0,
      },
    });
    expect(JSON.stringify(data)).not.toContain('jdoe');
  });

  it("gives Google only MonSTAR's own rating", () => {
    const own = unit([{ overallRating: 4.3, createdAt: '2026-03-02' }]);
    const data = unitJsonLd({ ...own, betterHandbookRatings: [1, 1] }, '');

    expect(data.aggregateRating?.ratingValue).toBe(4.3);
    expect(data.aggregateRating?.reviewCount).toBe(1);
  });

  it('leaves out rating and reviews when the unit has none', () => {
    const data = unitJsonLd(unit([]), 'https://monstar.wired.org.au/unit/x');

    expect(data.aggregateRating).toBeUndefined();
    expect(data.review).toBeUndefined();
  });
});
