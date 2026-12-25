import { IReview, IReviewAuthorPopulated } from './review.schema';

type Votes = Pick<IReview | IReviewAuthorPopulated, 'likes' | 'dislikes'>;

/** The order a unit page starts with. */
export const byMostLikes = (a: Votes, b: Votes) =>
  b.likes - b.dislikes - (a.likes - a.dislikes);
