import { IUnit, IUnitDeeplyPopulated } from './unit.schema';

export const overallRatingOf = ({
  reviews,
  avgOverallRating,
  betterHandbookRatings = [],
}: Pick<
  IUnit | IUnitDeeplyPopulated,
  'reviews' | 'avgOverallRating' | 'betterHandbookRatings'
>) => {
  const count = reviews.length + betterHandbookRatings.length;
  const sum = betterHandbookRatings.reduce(
    (total, rating) => total + rating,
    avgOverallRating * reviews.length
  );
  return { count, average: count && Number((sum / count).toFixed(6)) };
};

export const starsOf = (average: number) =>
  [1, 2, 3, 4, 5].map((star) =>
    star <= Math.floor(average)
      ? 'star-fill'
      : star <= Math.ceil(average)
        ? 'star-half'
        : 'star'
  );
