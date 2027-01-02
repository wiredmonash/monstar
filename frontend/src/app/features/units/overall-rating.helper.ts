import { IUnit, IUnitDeeplyPopulated } from './unit.schema';

export const overallRatingOf = ({
  reviews,
  avgOverallRating,
  betterHandbookRatings = [],
  quickRatings = [],
}: Pick<
  IUnit | IUnitDeeplyPopulated,
  'reviews' | 'avgOverallRating' | 'betterHandbookRatings' | 'quickRatings'
>) => {
  const reviewCount = reviews.length + betterHandbookRatings.length;
  const count = reviewCount + quickRatings.length;
  const sum = [...betterHandbookRatings, ...quickRatings].reduce(
    (total, rating) => total + rating,
    avgOverallRating * reviews.length
  );
  return {
    count,
    reviewCount,
    average: count && Number((sum / count).toFixed(6)),
  };
};

const amount = (count: number, what: string) =>
  `${count} ${what}${count === 1 ? '' : 's'}`;

export const countText = (ratings: number, reviews: number) => {
  if (!ratings) return 'No reviews';
  if (ratings === reviews) return amount(reviews, 'review');
  return [
    amount(ratings, 'rating'),
    ...(reviews ? [amount(reviews, 'review')] : []),
  ].join(', ');
};

export const starsOf = (average: number) =>
  [1, 2, 3, 4, 5].map((star) =>
    star <= Math.floor(average)
      ? 'star-fill'
      : star <= Math.ceil(average)
        ? 'star-half'
        : 'star'
  );
