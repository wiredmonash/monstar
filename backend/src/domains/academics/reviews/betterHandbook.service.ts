import { TagManager, UnitRepository } from '@domains/academics/units';
import CacheProvider from '@infrastructure/cache/cache';

import { fetchBetterHandbookReviews } from './betterHandbook.gateway';

const firstLetters = (text: string) =>
  text
    .replace(/[^\p{L}\p{N}]/gu, '')
    .slice(0, 50)
    .toLowerCase();

const reviewsNotOnMonstar = async () => {
  const reviews = await fetchBetterHandbookReviews();
  const units = await UnitRepository.findWithReviewTexts(
    reviews.map((review) => review.unitCode.toLowerCase())
  );
  const onMonstar = new Set(
    units.flatMap((unit) =>
      unit.reviews.map(
        (review) => unit.unitCode + firstLetters(review.description)
      )
    )
  );
  return reviews.filter(
    (review) =>
      !onMonstar.has(review.unitCode.toLowerCase() + firstLetters(review.text))
  );
};

export const updateFromBetterHandbook = async () => {
  if (!process.env.BETTER_HANDBOOK_API_KEY) return [];

  const reviews = await reviewsNotOnMonstar();
  const ratings = new Map<string, number[]>();
  for (const { unitCode, overallRating } of reviews) {
    const code = unitCode.toLowerCase();
    ratings.set(code, [...(ratings.get(code) ?? []), overallRating]);
  }

  if (await UnitRepository.saveBetterHandbookRatings(ratings)) {
    await TagManager.updateMostReviewsTag(1);
    await CacheProvider.invalidate('units:popular-cards');
  }
  return reviews;
};
