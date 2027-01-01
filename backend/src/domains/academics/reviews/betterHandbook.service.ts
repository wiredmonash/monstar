import { TagManager, UnitRepository } from '@domains/academics/units';
import CacheProvider from '@infrastructure/cache/cache';

import { fetchBetterHandbookReviews } from './betterHandbook.gateway';

const lettersOf = (text: string) =>
  text.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();

const isCopy = (theirs: string, ours: string) =>
  theirs === ours ||
  ours.match(/.{50}/g)?.some((passage) => theirs.includes(passage));

const reviewsNotOnMonstar = async () => {
  const reviews = await fetchBetterHandbookReviews();
  const units = await UnitRepository.findWithReviewTexts(
    reviews.map((review) => review.unitCode.toLowerCase())
  );
  const onMonstar = new Map(
    units.map((unit) => [
      unit.unitCode,
      unit.reviews.map((review) => lettersOf(review.description)),
    ])
  );
  return reviews.filter((review) => {
    const theirs = lettersOf(review.text);
    return !onMonstar
      .get(review.unitCode.toLowerCase())
      ?.some((ours) => isCopy(theirs, ours));
  });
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
