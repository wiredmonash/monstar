import { firstSemesterOf, semesterOf } from '../../new-unit.helper';
import { INewUnit } from '../../unit.schema';
import { Poster } from '../new-units.types';
import { facultyOf } from './faculty-of';
import { lettersIn, longestWordIn } from './letters';

const LARGEST = 3.1;
const LETTERS_IN_A_LINE = 22.6;
const LETTERS_IN_A_TITLE = 130;

export const titleSize = (name: string) =>
  Math.min(
    LARGEST,
    LETTERS_IN_A_LINE / longestWordIn(name),
    Math.sqrt(LETTERS_IN_A_TITLE / lettersIn(name))
  );

const posterFor = (unit: INewUnit): Poster => {
  const semester = firstSemesterOf(unit.offerings);
  const first = unit.offerings.filter(
    ({ period }) => semesterOf(period) === semester
  );
  return {
    unitCode: unit.unitCode,
    name: unit.name,
    size: titleSize(unit.name),
    faculty: facultyOf(unit.school),
    when: semester ? `Semester ${semester}` : first[0].period,
    where: [...new Set(first.map(({ location }) => location))].join(', '),
  };
};

const shuffled = <T>(items: T[]) =>
  items
    .map((item) => ({ item, place: Math.random() }))
    .sort((a, b) => a.place - b.place)
    .map(({ item }) => item);

export const postersOf = (units: INewUnit[]) =>
  shuffled([...new Set(units.map(({ school }) => school))]).map((school) => {
    const [unit] = shuffled(
      units.filter((other) => other.school === school)
    ).sort((a, b) => Number(a.level > 4) - Number(b.level > 4));
    return posterFor(unit);
  });
