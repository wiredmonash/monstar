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
  /** The what-if, in per cent and not in marks. */
  guess: number | null;
}

export interface RecordUnit {
  /** Random, so that two devices never give different units the same one. */
  id: string;
  code: string;
  name: string;
  level: number | null;
  creditPoints: number | null;
  tasks: RecordTask[];
  mark: number | null;
  outcome: SetFail | Uncounted | null;
  guess: number | null;
}

export interface GradeRecord {
  version: 1;
  units: RecordUnit[];
  targetWam: number;
  /** Units still to take that are not in `units` yet. */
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

function assume(task: RecordTask): RecordTask {
  if (task.mark !== null) return task;
  if (isPassFail(task)) return { ...task, mark: task.outOf };
  return task.guess === null ? task : { ...task, mark: task.guess, outOf: 100 };
}

export const tasksWhatIf = (unit: RecordUnit): Result | null =>
  resultFromTasks(unit.tasks.map(assume));

/** Marks since then may have put the what-if out of reach. */
function ownGuess({ guess, tasks }: RecordUnit): number | null {
  if (guess === null) return null;
  const { low, high } = markRange(tasks);
  return Math.min(high, Math.max(low, guess));
}

export function whatIfResult(unit: RecordUnit): Result | null {
  const guess = ownGuess(unit);
  return tasksWhatIf(unit) ?? (guess === null ? null : resultFor(guess));
}

const openTasks = (tasks: RecordTask[]) =>
  tasks.filter((task) => task.mark === null && !isPassFail(task));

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

/** With only pass or fail hurdles open, there is nothing left to aim. */
export const canAim = (unit: RecordUnit): boolean =>
  finalResult(unit) === null &&
  (openTasks(unit.tasks).length > 0 || tasksWhatIf(unit) === null);

export type SizedUnit = RecordUnit & { level: number; creditPoints: number };

export const isSized = (unit: RecordUnit): unit is SizedUnit =>
  unit.level !== null && unit.creditPoints !== null;

/** A unit of unknown size is in none of them: any size would be made up. */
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

export const unitsNow = (units: RecordUnit[]): number =>
  splitUnits(units).open.filter((unit) => unit.creditPoints > 0).length;

export type WamNeed = Need & {
  over: number;
  /** They count differently, so a plain average would mislead. */
  mixed: boolean;
};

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
  /** Null when the answer is about all that is left. */
  task: RecordTask | null;
  hurdles: RecordTask[];
  rows: { grade: string; need: Need }[];
}

/**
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

// The same limits as on the server (grades.model.ts)
export const MOST_UNITS = 100;
export const MOST_TASKS = 50;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isIn = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && value >= min && value <= max;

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

function text(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Expected text');
  return value.slice(0, 200);
}

function list(value: unknown, most: number): Record<string, unknown>[] {
  if (!Array.isArray(value) || value.length > most || !value.every(isObject)) {
    throw new Error('Expected a list');
  }
  return value;
}

/** The saved ids, so that a reload does not mix items up, or fresh ones. */
function idsOf<T>(
  items: Record<string, unknown>[],
  isId: (id: unknown) => id is T,
  fresh: (index: number) => T
): T[] {
  const ids = items.map(({ id }) => id);
  return new Set(ids).size === ids.length && ids.every(isId)
    ? ids
    : ids.map((_, i) => fresh(i));
}

const isUnitId = (id: unknown): id is string =>
  typeof id === 'string' && /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/.test(id);

const isTaskId = (id: unknown): id is number =>
  Number.isInteger(id) && isIn(id, 1, 1e9);

function parseTask(raw: Record<string, unknown>, id: number): RecordTask {
  const outOf = numberIn(raw['outOf'], 0.01, 10000);
  const task: RecordTask = {
    id,
    name: text(raw['name']),
    weight: numberIn(raw['weight'], 0, 100),
    mark: numberOrNull(raw['mark'], 0, outOf),
    outOf,
    hurdle: numberOrNull(raw['hurdle'], 0, 100),
    guess: numberOrNull(raw['guess'], 0, 100),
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

function parseUnit(raw: Record<string, unknown>, id: string): RecordUnit {
  const outcome = [
    ...SET_FAILS.map((row) => row.grade),
    ...UNCOUNTED.map((row) => row.value),
  ].find((value) => value === raw['outcome']);
  if (!outcome && raw['outcome'] !== null) {
    throw new Error('Unknown outcome');
  }
  const tasks = list(raw['tasks'], MOST_TASKS);
  const taskIds = idsOf(tasks, isTaskId, (i) => i + 1);
  const mark = numberOrNull(raw['mark'], 0, 100);
  const guess = numberOrNull(raw['guess'], 0, 100);
  return {
    id,
    code: text(raw['code']),
    name: text(raw['name']),
    level: numberOrNull(raw['level'], 0, 9),
    creditPoints: numberOrNull(raw['creditPoints'], 0, 96),
    tasks: tasks.map((task, i) => parseTask(task, taskIds[i])),
    mark: mark === null ? null : Math.round(mark),
    outcome: outcome ?? null,
    guess: guess === null ? null : Math.round(guess),
  };
}

export const parseRecord = (json: string) => readRecord(JSON.parse(json));

export function readRecord(raw: unknown): GradeRecord {
  if (!isObject(raw) || raw['version'] !== 1) {
    throw new Error('Not a grade record');
  }
  const units = list(raw['units'], MOST_UNITS);
  const ids = idsOf(units, isUnitId, () => crypto.randomUUID());
  return {
    version: 1,
    units: units.map((unit, i) => parseUnit(unit, ids[i])),
    targetWam: numberIn(raw['targetWam'], 0, 100),
    laterUnits: Math.round(numberIn(raw['laterUnits'], 0, 48)),
    malaysia: raw['malaysia'] === true,
  };
}
