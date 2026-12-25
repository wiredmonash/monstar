/**
 * When each handbook teaching period runs, so rules can tell "before" from "at
 * the same time". Dates are the 2027 ones from Monash's census dates page, first
 * day to the end of final assessment. Later years move by a few days, which the
 * rules allow for (see SAME_BREAK_DAYS in rules.ts).
 * https://www.monash.edu/students/admin/enrolments/dates/census/tabs-census-dates-and-teaching-periods/2027-census-dates-and-teaching-periods
 */

/** The part of a year whose study load a period counts towards. */
export type LoadTerm = 'summerB' | 'sem1' | 'winter' | 'sem2' | 'summerA';

export interface Period {
  /** The name the handbook uses */
  name: string;
  /** Short and unique, used on screen and in shared links */
  id: string;
  label: string;
  /** Days since 1 January of the year the period is listed under */
  start: number;
  end: number;
  /** Where its credit points go, split evenly. Offset is in years. */
  load: { term: LoadTerm; offset: number }[];
}

/** The longest plan */
export const MAX_YEARS = 8;

const day = (month: number, date: number, offset = 0) =>
  Math.round(
    (Date.UTC(2027 + offset, month - 1, date) - Date.UTC(2027, 0, 1)) / 86400000
  );

const at = (...terms: (LoadTerm | [LoadTerm, number])[]) =>
  terms.map((term) =>
    typeof term === 'string'
      ? { term, offset: 0 }
      : { term: term[0], offset: term[1] }
  );

type Row = [
  name: string,
  id: string,
  label: string,
  start: number,
  end: number,
  load: Period['load'],
];

// prettier-ignore
const ROWS: Row[] = [
  ['First semester', 'S1', 'Semester 1', day(3, 1), day(6, 25), at('sem1')],
  ['Second semester', 'S2', 'Semester 2', day(7, 26), day(11, 19), at('sem2')],
  ['Summer semester A', 'SSA', 'Summer A', day(11, 1), day(2, 11, 1), at('summerA')],
  ['Summer semester B', 'SSB', 'Summer B', day(1, 4), day(2, 12), at('summerB')],
  ['Winter semester', 'WS', 'Winter', day(6, 21), day(7, 23), at('winter')],
  ['Full year', 'FY', 'Full year', day(3, 1), day(11, 19), at('sem1', 'sem2')],
  ['Full year extended', 'FYX', 'Full year (ext)', day(1, 18), day(11, 19), at('sem1', 'sem2')],
  ['First semester (extended)', 'S1X', 'Sem 1 (ext)', day(1, 18), day(6, 25), at('sem1')],
  ['Second semester (extended)', 'S2X', 'Sem 2 (ext)', day(6, 21), day(11, 19), at('sem2')],
  ['First semester (Northern)', 'S1N', 'Sem 1 (North)', day(9, 13), day(12, 17), at('sem2')],
  ['Second semester (Northern)', 'S2N', 'Sem 2 (North)', day(2, 22), day(6, 25), at('sem1')],
  ['Second semester to First semester', 'S2S1', 'Sem 2 to Sem 1', day(7, 26), day(6, 23, 1), at('sem2', ['sem1', 1])],
  ['Second semester to Summer semester A', 'S2SA', 'Sem 2 to Summer A', day(7, 26), day(2, 11, 1), at('sem2', 'summerA')],
  ['Summer semester A to First semester', 'SAS1', 'Summer A to Sem 1', day(11, 2, -1), day(6, 25), at(['summerA', -1], 'sem1')],
  ['Trimester 1', 'TR1', 'Trimester 1', day(1, 4), day(4, 9), at('sem1')],
  ['Trimester 2', 'TR2', 'Trimester 2', day(5, 10), day(7, 30), at('sem1')],
  ['Trimester 3', 'TR3', 'Trimester 3', day(8, 16), day(11, 5), at('sem2')],
  ['Term 1', 'T1', 'Term 1', day(1, 4), day(3, 31), at('sem1')],
  ['Term 2', 'T2', 'Term 2', day(4, 5), day(6, 30), at('sem1')],
  ['Term 3', 'T3', 'Term 3', day(7, 5), day(9, 30), at('sem2')],
  ['Term 4', 'T4', 'Term 4', day(10, 4), day(12, 24), at('sem2')],
  ['Teaching period 1', 'TP1', 'Online TP1', day(1, 4), day(2, 19), at('sem1')],
  ['Teaching period 2', 'TP2', 'Online TP2', day(3, 1), day(4, 23), at('sem1')],
  ['Teaching period 3', 'TP3', 'Online TP3', day(5, 3), day(6, 18), at('sem1')],
  ['Teaching period 4', 'TP4', 'Online TP4', day(6, 28), day(8, 13), at('sem2')],
  ['Teaching period 5', 'TP5', 'Online TP5', day(8, 23), day(10, 8), at('sem2')],
  ['Teaching period 6', 'TP6', 'Online TP6', day(10, 18), day(12, 3), at('sem2')],
  ['Research quarter 1', 'RQ1', 'Research Q1', day(1, 1), day(3, 31), at('sem1')],
  ['Research quarter 2', 'RQ2', 'Research Q2', day(4, 1), day(6, 30), at('sem1')],
  ['Research quarter 3', 'RQ3', 'Research Q3', day(7, 1), day(9, 30), at('sem2')],
  ['Research quarter 4', 'RQ4', 'Research Q4', day(10, 1), day(12, 31), at('sem2')],
  ['October intake teaching period, Malaysia campus', 'OCT', 'October (MY)', day(10, 25), day(2, 11, 1), at('sem2')],
  ['Monash Indonesia semester 1', 'IS1', 'Indonesia Sem 1', day(2, 1), day(6, 12), at('sem1')],
  ['Monash Indonesia semester 2', 'IS2', 'Indonesia Sem 2', day(7, 26), day(11, 19), at('sem2')],
  ['Monash Indonesia term 1', 'IT1', 'Indonesia Term 1', day(1, 11), day(3, 6), at('sem1')],
  ['Monash Indonesia term 2', 'IT2', 'Indonesia Term 2', day(4, 19), day(6, 12), at('sem1')],
  ['Monash Indonesia term 3', 'IT3', 'Indonesia Term 3', day(7, 12), day(9, 4), at('sem2')],
  ['Monash Indonesia term 4', 'IT4', 'Indonesia Term 4', day(9, 27), day(11, 20), at('sem2')],
];

const ALTERNATE = ' - alternate';

/** Every known period, in the order they start */
export const PERIODS: readonly Period[] = ROWS.map(
  ([name, id, label, start, end, load]) => ({
    name,
    id,
    label,
    start,
    end,
    load,
  })
).sort((a, b) => a.start - b.start || a.end - b.end);

const BY_ID = new Map(PERIODS.map((period) => [period.id, period]));
const BY_NAME = new Map(PERIODS.map((period) => [period.name, period]));

export const periodById = (id: string) => BY_ID.get(id);

/**
 * The period for a handbook name. An "alternate" period runs in the same part
 * of the year on its own dates, so it counts as the one it is named after.
 */
export const periodByName = (name: string) =>
  BY_NAME.get(
    name.endsWith(ALTERNATE) ? name.slice(0, -ALTERNATE.length) : name
  );

/** A teaching period in a calendar year. Slots are compared by `key`. */
export interface Slot {
  key: string;
  year: number;
  period: Period;
  start: number;
  end: number;
}

const slots = new Map<string, Slot>();

export const slotOf = (year: number, period: Period): Slot => {
  const key = `${year}${period.id}`;
  let slot = slots.get(key);
  if (!slot) {
    const base = (year - 2027) * 365;
    slot = {
      key,
      year,
      period,
      start: base + period.start,
      end: base + period.end,
    };
    slots.set(key, slot);
  }
  return slot;
};

export const slotByKey = (key: string): Slot | undefined => {
  const match = /^(\d{4})(\w+)$/.exec(key);
  const period = match && periodById(match[2]);
  return period ? slotOf(Number(match[1]), period) : undefined;
};

/** The parts of a year in order, each with its own study load */
export const TERM_ORDER: LoadTerm[] = [
  'summerB',
  'sem1',
  'winter',
  'sem2',
  'summerA',
];

export const termIndex = (year: number, term: LoadTerm) =>
  year * TERM_ORDER.length + TERM_ORDER.indexOf(term);

/** Whether a student who starts in the middle of `startYear` can take it */
export const isAfterMidYear = ({ year, period }: Slot, startYear: number) =>
  period.load.every(
    ({ term, offset }) =>
      termIndex(year + offset, term) >= termIndex(startYear, 'sem2')
  );

export const byTime = (a: Slot, b: Slot) => a.start - b.start || a.end - b.end;
