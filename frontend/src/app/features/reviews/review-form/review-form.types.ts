import { Semester } from '@features/units/enums';

export interface Answers {
  title: string;
  description: string;
  semester: Semester | '';
  year: string;
  contentRating: number;
  facultyRating: number;
  relevancyRating: number;
}
