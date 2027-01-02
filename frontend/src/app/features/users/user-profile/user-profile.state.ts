import { IReviewFullyPopulated } from '@features/reviews/review.schema';
import { IUser } from '../user.schema';

export interface State {
  username: string | null;
  authcate: string | null;
  user: IUser | null;
  profileImg: string;
  isCurrentUser: boolean;
  reviews: IReviewFullyPopulated[];
  canRate?: boolean;
  showFinishedUnits?: boolean;
}
