import { GRADES } from '@domains/academics/reviews/review.model';

const MIN_GRADES = 5;

export const countGrades = (grades: (string | null | undefined)[]) => {
  const counts = Object.fromEntries(
    GRADES.map((grade) => [
      grade,
      grades.filter((other) => other === grade).length,
    ])
  );
  const numbers = Object.values(counts);
  const total = numbers.reduce((sum, count) => sum + count, 0);
  return total >= MIN_GRADES && !numbers.includes(total) ? counts : undefined;
};
