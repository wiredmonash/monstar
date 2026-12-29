import { GRADES } from '@domains/academics/reviews/review.model';

type Grade = (typeof GRADES)[number];
export type GradeCounts = Record<Grade, number>;

const MIN_GRADES = 5;

export const countGrades = (
  grades: (string | null | undefined)[]
): GradeCounts | undefined => {
  const counts = Object.fromEntries(
    GRADES.map((grade) => [grade, 0])
  ) as GradeCounts;
  let total = 0;
  for (const grade of grades) {
    if (!GRADES.includes(grade as Grade)) continue;
    counts[grade as Grade]++;
    total++;
  }
  const allSame = Object.values(counts).includes(total);
  return total >= MIN_GRADES && !allSame ? counts : undefined;
};
