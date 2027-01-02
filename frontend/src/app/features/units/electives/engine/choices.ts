import { Semester } from '../../enums';
import { Choices, LeftOut, Sort, Time } from '../electives.types';

export const CAMPUSES = ['Clayton', 'Caulfield', 'Malaysia', 'Peninsula'];

export const TIMES: { value: Time; label: string; periods: Semester[] }[] = [
  { value: 'semester-1', label: 'semester 1', periods: ['First semester'] },
  { value: 'semester-2', label: 'semester 2', periods: ['Second semester'] },
  {
    value: 'summer',
    label: 'summer',
    periods: ['Summer semester A', 'Summer semester B'],
  },
  { value: 'winter', label: 'winter', periods: ['Winter semester'] },
];

export const LEFT_OUT: LeftOut[] = ['exams', 'tests', 'hurdles'];

export const SORTS: { value: Sort; label: string }[] = [
  { value: 'rating', label: 'Best rated' },
  { value: 'subject', label: 'Subject' },
  { value: 'smallest-tasks', label: 'Smallest tasks' },
];

const APRIL = 3;
const AUGUST = 7;

const nextSemester = (today: Date): Time =>
  today.getMonth() >= APRIL && today.getMonth() <= AUGUST
    ? 'semester-2'
    : 'semester-1';

export const readChoices = (
  link: Pick<URLSearchParams, 'get' | 'getAll'>,
  lastCampuses: string[],
  today: Date
): Choices => ({
  campus:
    CAMPUSES.find((campus) => campus === link.get('campus')) ??
    lastCampuses.find((campus) => CAMPUSES.includes(campus)) ??
    CAMPUSES[0],
  when:
    TIMES.find(({ value }) => value === link.get('when'))?.value ??
    nextSemester(today),
  without: LEFT_OUT.filter((kind) => link.getAll('without').includes(kind)),
  level: link.getAll('level'),
  faculty: link.getAll('faculty'),
  sort:
    SORTS.find(({ value }) => value === link.get('sort'))?.value ?? 'rating',
});
