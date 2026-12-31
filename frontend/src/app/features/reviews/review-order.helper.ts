import { IReview } from './review.schema';

/** The order a unit page starts with. */
export const byMostLikes = (
  a: Pick<IReview, 'likes' | 'dislikes'>,
  b: Pick<IReview, 'likes' | 'dislikes'>
) => b.likes - b.dislikes - (a.likes - a.dislikes);
