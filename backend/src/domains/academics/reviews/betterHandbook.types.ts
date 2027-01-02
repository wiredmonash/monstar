export interface BetterHandbookReview {
  id: number;
  unitCode: string;
  title: string;
  text: string;
  yearCompleted: number;
  overallRating: number;
  teachingRating: number;
  contentRating: number;
  difficultyRating: number;
  workloadRating: number;
  createdAt: string;
}

export type UncheckedReview = Record<keyof BetterHandbookReview, unknown>;
