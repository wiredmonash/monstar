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
