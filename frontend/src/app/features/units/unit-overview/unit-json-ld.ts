import { IUnitDeeplyPopulated } from '../unit.schema';

/**
 * schema.org Course markup for a unit page, with its rating and reviews, so
 * search engines can show star ratings in results. A page that shows only some
 * of the reviews passes those.
 */
export function unitJsonLd(
  unit: IUnitDeeplyPopulated,
  url: string,
  reviews = unit.reviews
) {
  const rating = (ratingValue: number) => ({
    '@type': 'Rating',
    ratingValue,
    bestRating: 5,
    worstRating: 0,
  });

  return {
    '@context': 'https://schema.org',
    '@type': 'Course',
    name: `${unit.unitCode.toUpperCase()} - ${unit.name}`,
    courseCode: unit.unitCode.toUpperCase(),
    description: unit.description || undefined,
    url,
    provider: {
      '@type': 'CollegeOrUniversity',
      name: 'Monash University',
      sameAs: 'https://www.monash.edu',
    },
    // Google rejects an aggregateRating with no reviews behind it.
    ...(unit.reviews.length > 0 && {
      aggregateRating: {
        ...rating(+unit.avgOverallRating.toFixed(1)),
        '@type': 'AggregateRating',
        reviewCount: unit.reviews.length,
      },
      review: reviews.map((review) => ({
        '@type': 'Review',
        name: review.title,
        reviewBody: review.description,
        datePublished: new Date(review.createdAt).toISOString().split('T')[0],
        // Google requires an author. Usernames stay out: they default to a
        // student's authcate, and search engines keep what they read.
        author: { '@type': 'Person', name: 'Anonymous' },
        reviewRating: rating(review.overallRating),
      })),
    }),
  };
}
