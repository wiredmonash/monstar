import { Grade, Semester } from '@features/units/enums';
import { IUnit } from '@features/units/unit.schema';
import { IUser } from '@features/users/user.schema';

interface BaseReview {
  _id: string;
  title: string;
  description: string;
  semester: Semester;
  year: number;

  overallRating: number;
  relevancyRating: number;
  facultyRating: number;
  contentRating: number;

  likes: number;
  dislikes: number;

  author: string | IUser;

  createdAt: Date;
  updatedAt: Date;
}

export interface IReview extends BaseReview {
  unit: string | IUnit | null;
}

export interface IReviewAuthorPopulated extends BaseReview {
  author: IUser;
  unit: string | IUnit | null;
}

export interface IReviewFullyPopulated extends BaseReview {
  author: IUser;
  unit: IUnit;
}

export interface ICreateReview extends Omit<
  BaseReview,
  '_id' | 'likes' | 'dislikes' | 'createdAt' | 'updatedAt'
> {
  author: string;
  /** Null takes it away. Left out, it stays as it is. */
  grade?: Grade | null;
}

/** Your own review. The API sends nobody the grade on somebody else's. */
export interface IMyReview extends IReviewFullyPopulated {
  grade?: Grade | null;
}

export interface IUpdateReview extends ICreateReview {
  _id: string;
}

/** Longest title and description that the review form lets through. */
export const REVIEW_MAX_LENGTHS = { title: 100, description: 5000 };
