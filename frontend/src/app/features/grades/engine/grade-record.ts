import { Fraction } from './fraction';
import {
  BANDS,
  CountedUnit,
  markRange,
  Need,
  needForMark,
  needForWam,
  Result,
  resultFor,
  resultFromTasks,
  SET_FAILS,
  Task,
  unitProgress,
  wamWeight,
} from './grade-math';

/** Results that leave the WAM and GPA alone. */
export const UNCOUNTED = [
  { value: 'CREDIT', label: 'Credit or exemption' },
  { value: 'SFR', label: 'SFR (satisfied requirements)' },
  { value: 'NSR', label: 'NSR (not satisfied)' },
  { value: 'PGO', label: 'PGO (pass, no mark)' },
  { value: 'NGO', label: 'NGO (fail, no mark)' },
  { value: 'WDN', label: 'WDN (withdrawn, no penalty)' },
] as const;

type SetFail = (typeof SET_FAILS)[number]['grade'];
type Uncounted = (typeof UNCOUNTED)[number]['value'];

export interface RecordTask extends Task {
  id: number;
  name: string;
  /** What-if per cent for a task with no mark yet. */
  guess: number | null;
}

export interface RecordUnit {
  id: number;
  code: string;
  name: string;
  /** Null while not known. The unit is not counted until both are filled in. */
  level: number | null;
  creditPoints: number | null;
  tasks: RecordTask[];
  /** The released unit mark. It wins over the tasks. */
  mark: number | null;
  /** A result that is not a mark. It wins over everything. */
  outcome: SetFail | Uncounted | null;
  /** What-if unit mark, used until the tasks can give one. */
  guess: number | null;
}

export interface GradeRecord {
  version: 1;
  /** Newest first. */
  units: RecordUnit[];
  targetWam: number;
  /** Units still to take that are not in the record, 6 credit points each. */
  laterUnits: number;
  malaysia: boolean;
}

export const EMPTY_RECORD: GradeRecord = {
  version: 1,
  units: [],
  targetWam: 70,
  laterUnits: 0,
  malaysia: false,
};

export const nextId = (items: { id: number }[]) =>
  Math.max(0, ...items.map((item) => item.id)) + 1;

/* --------------------------------- Results -------------------------------- */

/** The unit's result so far: null while it is open. */
export function finalResult(unit: RecordUnit): Result | 'uncounted' | null {
  const fail = SET_FAILS.find((row) => row.grade === unit.outcome);
  if (fail) return { mark: fail.mark, grade: fail.grade };
  if (unit.outcome) return 'uncounted';
  if (unit.mark !== null) return resultFor(unit.mark);
  return resultFromTasks(unit.tasks);
}

/** A hurdle with no weight has no mark: it is met or missed. */
export const isPassFail = (task: Task) =>
  task.weight === 0 && task.hurdle !== null;

/** Counts a what-if as a mark, and an open pass or fail hurdle as met. */
function assume(task: RecordTask): RecordTask {
  if (task.mark !== null) return task;
  if (isPassFail(task)) return { ...task, mark: task.outOf };
  return task.guess === null ? task : { ...task, mark: task.guess, outOf: 100 };
}

/** The result if every task what-if comes true, or null if one is missing. */
export const tasksWhatIf = (unit: RecordUnit): Result | null =>
  resultFromTasks(unit.tasks.map(assume));

/** The unit's own what-if. Marks since then may have put it out of reach. */
function ownGuess({ guess, tasks }: RecordUnit): number | null {
  if (guess === null) return null;
  const { low, high } = markRange(tasks);
  return Math.min(high, Math.max(low, guess));
}

/** The result if every what-if comes true, for a unit that is still open. */
export function whatIfResult(unit: RecordUnit): Result | null {
  const guess = ownGuess(unit);
  return tasksWhatIf(unit) ?? (guess === null ? null : resultFor(guess));
}

const openTasks = (tasks: RecordTask[]) =>
  tasks.filter((task) => task.mark === null && !isPassFail(task));

/**
 * The unit with its what-ifs set so that it ends on this mark: the same per
 * cent on every open task, or on the unit itself while its tasks can't say.
 */
export function aimAt(unit: RecordUnit, mark: number): RecordUnit {
  const { earned, open, weights } = unitProgress(unit.tasks);
  const tasks = openTasks(unit.tasks);
  if (tasks.length === 0 || open.isZero() || weights.round(6) !== 100) {
    return { ...unit, guess: mark };
  }
  const percent = Fraction.of(mark)
    .minus(earned)
    .times(Fraction.of(100))
    .over(open)
    .ceil(1);
  const guess = Math.min(100, Math.max(0, percent));
  return {
    ...unit,
    tasks: unit.tasks.map((task) =>
      tasks.includes(task) ? { ...task, guess } : task
    ),
  };
}

/** The mark the what-ifs add up to, before a missed hurdle lowers it. */
export function aimedMark(unit: RecordUnit): number | null {
  const tasks = unit.tasks.map((task) =>
    isPassFail(task)
      ? { ...task, mark: task.outOf }
      : { ...assume(task), hurdle: null }
  );
  return resultFromTasks(tasks)?.mark ?? ownGuess(unit);
}

/** Whether `aimAt` can move the result: not once only hurdles are open. */
export const canAim = (unit: RecordUnit): boolean =>
  finalResult(unit) === null &&
  (openTasks(unit.tasks).length > 0 || tasksWhatIf(unit) === null);

export type SizedUnit = RecordUnit & { level: number; creditPoints: number };

/** Whether it is known how much the unit counts for. */
export const isSized = (unit: RecordUnit): unit is SizedUnit =>
  unit.level !== null && unit.creditPoints !== null;

/**
 * Splits the record into what counts, what is open, and the what-ifs. A unit
 * of unknown size is in none of them, since any size would be made up.
 */
export function splitUnits(units: RecordUnit[]) {
  const done: CountedUnit[] = [];
  const open: SizedUnit[] = [];
  const guessed: CountedUnit[] = [];
  for (const unit of units) {
    const result = finalResult(unit);
    if (result === 'uncounted' || !isSized(unit)) continue;
    if (result) {
      done.push({ ...unit, result });
      continue;
    }
    open.push(unit);
    const whatIf = whatIfResult(unit);
    if (whatIf) guessed.push({ ...unit, result: whatIf });
  }
  return { done, open, guessed };
}

/** Open units that count for something, so they are part of "units left". */
export const unitsNow = (units: RecordUnit[]): number =>
  splitUnits(units).open.filter((unit) => unit.creditPoints > 0).length;

export type WamNeed = Need & {
  /** How many units the average is over. */
  over: number;
  /** They count differently, so a plain average would mislead. */
  mixed: boolean;
};

/** What the open and later units must average, or null with nothing to go on. */
export function wamNeed(record: GradeRecord): WamNeed | null {
  const { done, open } = splitUnits(record.units);
  const later = Array.from({ length: record.laterUnits }, () => ({
    level: 2,
    creditPoints: 6,
    low: 0,
    high: 100,
  }));
  const toCome = [
    ...open.map((unit) => ({ ...unit, ...markRange(unit.tasks) })),
    ...later,
  ].filter((unit) => unit.creditPoints > 0);
  if (toCome.length === 0) return null;
  const weights = toCome.map((unit) =>
    wamWeight(unit.level, unit.creditPoints).round(6)
  );
  return {
    ...needForWam(done, toCome, record.targetWam),
    over: toCome.length,
    mixed: new Set(weights).size > 1,
  };
}

export interface UnitNeeds {
  /** The one task the answer is about, or null for all that is left. */
  task: RecordTask | null;
  /** Other open hurdles, which have to be met as well. */
  hurdles: RecordTask[];
  rows: { grade: string; need: Need }[];
}

/**
 * What is needed for each pass grade. What-ifs on other tasks count as marks.
 * With a what-if on every open task, the answer is about the heaviest one, so
 * it stays put while that task's slider moves.
 */
export function unitNeeds(tasks: RecordTask[]): UnitNeeds | null {
  if (tasks.length === 0) return null;
  const unmarked = tasks.filter((task) => task.mark === null);
  const open = unmarked.filter((task) => !isPassFail(task));
  const listed = tasks.reduce((total, task) => total + task.weight, 0);

  let subject = open.filter((task) => task.guess === null);
  // Weight that no task covers is still to come as well
  const unlisted = listed < 99.999999;
  if (subject.length === 0 && open.length > 0 && !unlisted) {
    subject = [open.reduce((a, b) => (b.weight > a.weight ? b : a))];
  }
  if (unmarked.length === 0 && !unlisted) return null;

  const assumed = tasks.map((task) =>
    subject.includes(task) ? task : assume(task)
  );
  const rows = [];
  for (const { grade, from } of BANDS) {
    if (from === 0) continue;
    const need = needForMark(assumed, from);
    if (!need) return null;
    rows.push({ grade, need });
  }
  const task = subject.length === 1 && !unlisted ? subject[0] : null;
  const hurdles = unmarked.filter(
    (other) => other !== task && other.guess === null && !!other.hurdle
  );
  return { task, hurdles, rows };
}

/* ---------------------------------- Files --------------------------------- */

// Far above any degree, and what the server takes (student-save.validator.ts).
// The page stops adding here too, so it can always read what it saved.
export const MOST_UNITS = 100;
export const MOST_TASKS = 50;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isIn = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && value >= min && value <= max;

/** The number, or null when it is missing or makes no sense. */
export const knownNumber = (value: unknown, min: number, max: number) =>
  isIn(value, min, max) ? value : null;

function numberIn(value: unknown, min: number, max: number): number {
  if (!isIn(value, min, max)) {
    throw new Error(`Expected a number from ${min} to ${max}`);
  }
  return value;
}

const numberOrNull = (value: unknown, min: number, max: number) =>
  value === null ? null : numberIn(value, min, max);

function text(value: unknown, repair: boolean): string {
  if (typeof value === 'string') return value.slice(0, 200);
  if (repair) return '';
  throw new Error('Expected text');
}

function list(
  value: unknown,
  most: number,
  repair: boolean
): Record<string, unknown>[] {
  if (
    !Array.isArray(value) ||
    (value.length > most && !repair) ||
    !value.every(isObject)
  ) {
    throw new Error('Expected a list');
  }
  return value.slice(0, most);
}

/** The saved ids, so that a reload does not mix units up, or fresh ones. */
function idsOf(items: Record<string, unknown>[]): number[] {
  const ids = items.map(({ id }) => id);
  return new Set(ids).size === ids.length &&
    ids.every((id) => Number.isInteger(id) && isIn(id, 1, 1e9))
    ? (ids as number[])
    : ids.map((_, i) => i + 1);
}

function parseTask(
  raw: Record<string, unknown>,
  id: number,
  repair: boolean
): RecordTask {
  const name = text(raw['name'], repair);
  const optional = repair ? knownNumber : numberOrNull;
  // Without one of these the mark says nothing, or counts for the wrong amount
  const readable =
    isIn(raw['outOf'], 0.01, 10000) &&
    isIn(raw['weight'], 0, 100) &&
    (raw['hurdle'] === null || isIn(raw['hurdle'], 0, 100));
  if (repair && !readable) {
    return {
      id,
      name,
      weight: knownNumber(raw['weight'], 0, 100) ?? 0,
      mark: null,
      outOf: knownNumber(raw['outOf'], 0.01, 10000) ?? 100,
      hurdle: null,
      guess: null,
    };
  }

  const outOf = numberIn(raw['outOf'], 0.01, 10000);
  const task: RecordTask = {
    id,
    name,
    weight: numberIn(raw['weight'], 0, 100),
    mark: optional(raw['mark'], 0, outOf),
    outOf,
    hurdle: numberOrNull(raw['hurdle'], 0, 100),
    guess: optional(raw['guess'], 0, 100),
  };
  if (!isPassFail(task)) return task;
  // The page only knows met and missed here, whatever the file scored it out of
  const met = task.mark === null ? null : !unitProgress([task]).hurdleMissed;
  return {
    ...task,
    outOf: 1,
    hurdle: 100,
    mark: met === null ? null : Number(met),
    guess: null,
  };
}

function parseUnit(
  raw: Record<string, unknown>,
  id: number,
  repair: boolean
): RecordUnit {
  const optional = repair ? knownNumber : numberOrNull;
  const outcome = [
    ...SET_FAILS.map((row) => row.grade),
    ...UNCOUNTED.map((row) => row.value),
  ].find((value) => value === raw['outcome']);
  if (!repair && !outcome && raw['outcome'] !== null) {
    throw new Error('Unknown outcome');
  }
  // Without its real result the unit must not count for another one, such as
  // the total of its tasks. Asking for its size again keeps it out until then.
  const resultLost =
    (!outcome && raw['outcome'] !== null) ||
    (raw['mark'] !== null && !isIn(raw['mark'], 0, 100));
  const tasks =
    repair && !Array.isArray(raw['tasks'])
      ? []
      : list(raw['tasks'], MOST_TASKS, repair);
  const taskIds = idsOf(tasks);
  const mark = optional(raw['mark'], 0, 100);
  const guess = optional(raw['guess'], 0, 100);
  return {
    id,
    code: text(raw['code'], repair),
    name: text(raw['name'], repair),
    level: optional(raw['level'], 0, 9),
    creditPoints: resultLost ? null : optional(raw['creditPoints'], 0, 96),
    tasks: tasks.map((task, i) => parseTask(task, taskIds[i], repair)),
    mark: mark === null ? null : Math.round(mark),
    outcome: outcome ?? null,
    guess: guess === null ? null : Math.round(guess),
  };
}

/**
 * Reads a saved or imported record. Throws when it is not one. With `repair`,
 * a missing or senseless value is left blank instead, never guessed.
 */
export function parseRecord(json: string, repair = false): GradeRecord {
  return readRecord(JSON.parse(json), repair);
}

/** `parseRecord` for JSON that is parsed already. */
export function readRecord(raw: unknown, repair = false): GradeRecord {
  if (!isObject(raw) || raw['version'] !== 1) {
    throw new Error('Not a grade record');
  }
  const { targetWam, laterUnits } = EMPTY_RECORD;
  const setting = (value: unknown, max: number, usual: number) =>
    repair ? (knownNumber(value, 0, max) ?? usual) : numberIn(value, 0, max);
  const units = list(raw['units'], MOST_UNITS, repair);
  const ids = idsOf(units);
  return {
    version: 1,
    units: units.map((unit, i) => parseUnit(unit, ids[i], repair)),
    targetWam: setting(raw['targetWam'], 100, targetWam),
    laterUnits: Math.round(setting(raw['laterUnits'], 48, laterUnits)),
    malaysia: raw['malaysia'] === true,
  };
}
