export interface IUser {
  _id: string;
  email: string;
  username?: string;

  reviews: string[];

  profileImg?: string;
  admin: boolean;

  likedReviews: string[];
  dislikedReviews: string[];

  quickRatings?: Partial<Record<string, number>>;
}

export type AuthState = 'logged out' | 'logged in';
