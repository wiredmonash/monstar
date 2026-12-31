import { IReviewAuthorPopulated } from '@features/reviews/review.schema';

export type PlacedReview = IReviewAuthorPopulated & { isGone?: boolean };
