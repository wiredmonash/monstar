import { GRADES } from '@domains/academics/reviews/review.model';

type Grade = (typeof GRADES)[number];
export type GradeCounts = Record<Grade, number>;

// Reviews carry their author's name, so with fewer grades the numbers would
// come close to telling whose they are, and one student could turn them
const MIN_GRADES = 5;

/**
 * How many reviews have each grade. Nothing while too few have one, or while
 * all have the same, which would tell the grade of every author.
 */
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
