import { Grade, Semester } from '@features/units/enums';

export interface Answers {
  title: string;
  description: string;
  semester: Semester | '';
  year: string;
  grade: Grade | '';
  contentRating: number;
  facultyRating: number;
  relevancyRating: number;
}
