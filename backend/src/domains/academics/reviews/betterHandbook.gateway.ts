import type {
  BetterHandbookReview,
  UncheckedReview,
} from './betterHandbook.types';

const UNITS_PER_PAGE = 36;
const MAX_PAGES = 10;

const objectsIn = (list: unknown): Record<string, unknown>[] =>
  Array.isArray(list)
    ? list.filter((item) => typeof item === 'object' && item !== null)
    : [];

const isText = (value: unknown) =>
  typeof value === 'string' && value.length <= 5000;

const isRating = (value: unknown) =>
  [1, 2, 3, 4, 5].some((rating) => rating === value);

const isReview = (review: UncheckedReview): review is BetterHandbookReview =>
  Number.isInteger(review.id) &&
  isText(review.unitCode) &&
  isText(review.title) &&
  isText(review.text) &&
  Number.isInteger(review.yearCompleted) &&
  isRating(review.overallRating) &&
  isRating(review.teachingRating) &&
  isRating(review.contentRating) &&
  isRating(review.difficultyRating) &&
  isRating(review.workloadRating) &&
  typeof review.createdAt === 'string' &&
  !Number.isNaN(Date.parse(review.createdAt));

const reviewsOf = (unit: Record<string, unknown>) =>
  objectsIn(unit.reviews)
    .map((review) => ({
      id: review.id,
      unitCode: unit.code,
      title: review.title,
      text: review.text,
      yearCompleted: review.yearCompleted,
      overallRating: review.overallRating,
      teachingRating: review.teachingRating,
      contentRating: review.contentRating,
      difficultyRating: review.difficultyRating,
      workloadRating: review.workloadRating,
      createdAt: review.createdAt,
    }))
    .filter(isReview);

const fetchMostReviewedUnits = async (page: number) => {
  const response = await fetch(
    `https://thebetterhandbook.com.au/api/units?university=monash-university&sortBy=reviews&pageSize=${UNITS_PER_PAGE}&page=${page}`,
    {
      headers: {
        Authorization: `Bearer ${process.env.BETTER_HANDBOOK_API_KEY}`,
      },
      signal: AbortSignal.timeout(5000),
    }
  );
  if (!response.ok)
    throw new Error(`The Better Handbook answered ${response.status}`);

  const [answer] = objectsIn([await response.json()]);
  return objectsIn(answer?.units);
};

export const fetchBetterHandbookReviews = async () => {
  if (!process.env.BETTER_HANDBOOK_API_KEY) return [];

  const reviews: BetterHandbookReview[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const units = await fetchMostReviewedUnits(page);
    const reviewed = units.filter((unit) => objectsIn(unit.reviews).length > 0);
    reviews.push(...reviewed.flatMap(reviewsOf));
    if (reviewed.length < UNITS_PER_PAGE) break;
  }
  return reviews;
};
