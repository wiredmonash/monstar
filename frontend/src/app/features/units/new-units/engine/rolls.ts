import { semesterOf } from '../../new-unit.helper';
import { INewUnit } from '../../unit.schema';
import { Choices, Roll, Ticket } from '../new-units.types';
import { facultyOf } from './faculty-of';
import { longestWordIn } from './letters';

export const EVERY_CAMPUS = 'every campus';
export const TAKE_TWO = 'Take two';

const within = (picked: string[], value: string) =>
  !picked.length || picked.includes(value);

export const thatFit = (units: INewUnit[], choices: Choices): INewUnit[] =>
  units
    .map((unit) => ({
      ...unit,
      offerings: unit.offerings.filter(
        ({ location }) =>
          choices.campus === EVERY_CAMPUS || choices.campus === location
      ),
    }))
    .filter(
      ({ offerings, level, school }) =>
        offerings.length &&
        within(choices.level, String(level)) &&
        within(choices.faculty, facultyOf(school).label)
    );

const semestersIn = (offerings: INewUnit['offerings']) => {
  const semesters = [1, 2].filter((semester) =>
    offerings.some(({ period }) => semesterOf(period) === semester)
  );
  return semesters.length ? [`Semester ${semesters.join(' and ')}`] : [];
};

const ticketFor = (units: INewUnit[]): Ticket => {
  const offerings = units.flatMap((unit) => unit.offerings);
  const older = units.flatMap(({ tookOver }) => tookOver?.from ?? []);
  const semesters = older.length ? semestersIn(offerings) : [];
  const otherTimes = offerings
    .map(({ period }) => period)
    .filter((period) => !semesterOf(period));
  const places = offerings.map(({ location }) => location);
  return {
    name: units[0].name,
    longestWord: longestWordIn(units[0].name),
    codes: units.map(({ unitCode }) => unitCode),
    older: [...new Set(older)],
    faculty: facultyOf(units[0].school),
    where: [...new Set([...semesters, ...otherTimes, ...places])].join(', '),
  };
};

const ticketsFor = (units: INewUnit[]) => {
  const sameName = new Map<string, INewUnit[]>();
  for (const unit of units) {
    const key = `${unit.name.toLowerCase()} ${unit.school}`;
    sameName.set(key, [...(sameName.get(key) ?? []), unit]);
  }
  return [...sameName.values()].map(ticketFor);
};

const mixFaculties = (tickets: Ticket[]) =>
  [...new Set(tickets.map(({ faculty }) => faculty))]
    .flatMap((faculty) =>
      tickets
        .filter((ticket) => ticket.faculty === faculty)
        .map((ticket, index, { length }) => ({
          ticket,
          place: (index + 0.5) / length,
        }))
    )
    .sort((a, b) => a.place - b.place)
    .map(({ ticket }) => ticket);

const TIMES = [
  { title: 'Semester 1', tab: 'Sem 1', semester: 1 },
  { title: 'Semester 2', tab: 'Sem 2', semester: 2 },
  { title: 'Other times', tab: 'Other', semester: undefined },
];

const byLevel = (units: INewUnit[]) =>
  [...units].sort(
    (a, b) => a.level - b.level || a.unitCode.localeCompare(b.unitCode)
  );

export const takeTwoRollOf = (units: INewUnit[]): Roll => ({
  title: TAKE_TWO,
  tab: TAKE_TWO,
  count: units.length,
  tickets: ticketsFor(byLevel(units)),
});

export const rollsOf = (units: INewUnit[]): Roll[] => {
  const sorted = byLevel(units);
  return TIMES.map(({ title, tab, semester }) => {
    const running = sorted
      .map((unit) => ({
        ...unit,
        offerings: unit.offerings.filter(
          ({ period }) => semesterOf(period) === semester
        ),
      }))
      .filter(({ offerings }) => offerings.length);
    return {
      title,
      tab,
      count: running.length,
      tickets: mixFaculties(ticketsFor(running)),
    };
  });
};
