import { IOffering } from '../unit.schema';

// The handbook's teaching periods and their short names. Names of the same
// length show in this order.
const SHORT_NAMES: Record<string, string> = {
  // Regular semesters
  'First semester': 'Sem 1',
  'Second semester': 'Sem 2',
  'First semester (extended)': 'Sem 1 Ext',
  'Second semester (extended)': 'Sem 2 Ext',
  'First semester - alternate': 'Sem 1 Alt',
  'Second semester - alternate': 'Sem 2 Alt',
  'First semester (Northern)': 'Sem 1 North',
  'Second semester (Northern)': 'Sem 2 North',
  'First semester (Northern) - alternate': 'Sem 1 North Alt',

  // Summer/Winter
  'Summer semester A': 'Summer A',
  'Summer semester B': 'Summer B',
  'Summer semester A - alternate': 'Summer A Alt',
  'Summer semester B - alternate': 'Summer B Alt',
  'Winter semester': 'Winter',
  'Winter semester - alternate': 'Winter Alt',

  // Terms/Trimesters
  'Term 1': 'Term 1',
  'Term 2': 'Term 2',
  'Term 3': 'Term 3',
  'Term 4': 'Term 4',
  'Trimester 1': 'Tri 1',
  'Trimester 2': 'Tri 2',
  'Trimester 3': 'Tri 3',

  // Teaching periods
  'Teaching period 1': 'TP 1',
  'Teaching period 2': 'TP 2',
  'Teaching period 3': 'TP 3',
  'Teaching period 4': 'TP 4',
  'Teaching period 5': 'TP 5',
  'Teaching period 6': 'TP 6',

  // MBA
  'MBA teaching period 1': 'MBA 1',
  'MBA teaching period 2': 'MBA 2',

  // Research
  'Research quarter 1': 'RQ 1',
  'Research quarter 2': 'RQ 2',
  'Research quarter 3': 'RQ 3',
  'Research quarter 4': 'RQ 4',

  // Monash Indonesia
  'Monash Indonesia term 1': 'MI Term 1',
  'Monash Indonesia term 2': 'MI Term 2',
  'Monash Indonesia term 3': 'MI Term 3',
  'Monash Indonesia term 4': 'MI Term 4',
  'Monash Indonesia semester 1': 'MI Sem 1',
  'Monash Indonesia semester 2': 'MI Sem 2',

  // Full year
  'Full year': 'Full Year',
  'Full year extended': 'Full Year Ext',

  // Combined periods
  'Summer semester A to First semester': 'Summer A-Sem 1',
  'Second semester to Summer semester A': 'Sem 2-Summer A',
  'Second semester to First semester': 'Sem 2-Sem 1',

  // Special cases
  'October intake teaching period, Malaysia campus': 'Oct MY',
};

const FULL_NAMES = new Map(
  Object.entries(SHORT_NAMES).map(([full, short]) => [short, full])
);
const LIST_ORDER = new Map(
  Object.values(SHORT_NAMES).map((short, index) => [short, index])
);

/**
 * The short names of the periods a unit is offered in, without duplicates.
 * Shortest first, then in the order listed above.
 */
export function shortPeriodNames(
  offerings: Pick<IOffering, 'period'>[]
): string[] {
  return [...new Set(offerings.map((offering) => offering.period))]
    .map((period) => SHORT_NAMES[period] ?? period)
    .sort(
      (a, b) =>
        a.length - b.length ||
        (LIST_ORDER.get(a) ?? Infinity) - (LIST_ORDER.get(b) ?? Infinity)
    );
}

/** The handbook's name for a short name. */
export function fullPeriodName(shortName: string): string {
  return FULL_NAMES.get(shortName) ?? shortName;
}
