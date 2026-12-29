import { Fraction } from './fraction';
import {
  BANDS,
  canMissHurdle,
  isOpen,
  markRange,
  needForMark,
  needForWam,
  resultFor,
  resultFromTasks,
  SET_FAILS,
  unitProgress,
  wamWeight,
} from './grade-math';
import { CountedUnit, Result } from './grade-math.types';
import {
  GradeRecord,
  RecordTask,
  RecordUnit,
  SizedUnit,
  UnitNeeds,
  WamNeed,
} from './grade-record.types';

export const UNCOUNTED = [
  { value: 'CREDIT', label: 'Credit or exemption' },
  { value: 'SFR', label: 'SFR (satisfied requirements)' },
  { value: 'NSR', label: 'NSR (not satisfied)' },
  { value: 'PGO', label: 'PGO (pass, no mark)' },
  { value: 'NGO', label: 'NGO (fail, no mark)' },
  { value: 'WDN', label: 'WDN (withdrawn, no penalty)' },
] as const;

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

export const canTry = (task: RecordTask) => isOpen(task) && task.weight > 0;

function assume(task: RecordTask): RecordTask {
  const percent = task.weight === 0 ? 100 : task.guess;
  if (percent === null) return task;
  const rest = (percent * task.outOf) / 100;
  return { ...task, marks: task.marks.map((mark) => mark ?? rest) };
}

export const tasksWhatIf = (unit: RecordUnit): Result | null =>
  resultFromTasks(unit.tasks.map(assume));

function ownGuess({ guess, tasks }: RecordUnit): number | null {
  if (guess === null) return null;
  const { low, high } = markRange(tasks);
  return Math.min(high, Math.max(low, guess));
}

export function whatIfResult(unit: RecordUnit): Result | null {
  const guess = ownGuess(unit);
  return tasksWhatIf(unit) ?? (guess === null ? null : resultFor(guess));
}

export function aimAt(unit: RecordUnit, mark: number): RecordUnit {
  const { earned, open, weights } = unitProgress(unit.tasks);
  const tasks = unit.tasks.filter(canTry);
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

export function aimedMark(unit: RecordUnit): number | null {
  const tasks = unit.tasks.map((task) => ({ ...assume(task), hurdle: null }));
  return resultFromTasks(tasks)?.mark ?? ownGuess(unit);
}

export const canAim = (unit: RecordUnit): boolean =>
  finalResult(unit) === null &&
  (unit.tasks.some(canTry) || tasksWhatIf(unit) === null);

export const isSized = (unit: RecordUnit): unit is SizedUnit =>
  unit.level !== null && unit.creditPoints !== null;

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

export function unitNeeds(tasks: RecordTask[]): UnitNeeds | null {
  const open = tasks.filter(canTry);
  const free = open.filter((task) => task.guess === null);
  const listed = unitProgress(tasks).weights.atLeast(Fraction.of(100));
  const rest = free.length > 0 || !listed ? free : open;
  const guessed = open.filter((task) => !rest.includes(task));
  const assumed = tasks.map((task) =>
    rest.includes(task) ? task : assume(task)
  );
  const rows = [];
  for (const { grade, from } of [...BANDS].reverse()) {
    if (from === 0) continue;
    const need = needForMark(assumed, from);
    if (!need) return null;
    rows.push({ grade, need });
  }
  const task = rest.length === 1 && listed ? rest[0] : null;
  const hurdles = tasks.filter(
    (other) =>
      canMissHurdle(other) && other !== task && !guessed.includes(other)
  );
  return { task, hurdles, guessed, rows };
}

export const MOST_UNITS = 100;
export const MOST_TASKS = 50;
export const MOST_MARKS = 50;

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

function marksIn(value: unknown, outOf: number): (number | null)[] {
  if (!Array.isArray(value) || !isIn(value.length, 1, MOST_MARKS)) {
    throw new Error('Expected a list of marks');
  }
  return value.map((mark) => numberOrNull(mark, 0, outOf));
}

function parseTask(raw: Record<string, unknown>, id: number): RecordTask {
  const outOf = numberIn(raw['outOf'], 0.01, 10000);
  return {
    id,
    name: text(raw['name']),
    weight: numberIn(raw['weight'], 0, 100),
    marks: marksIn(raw['marks'], outOf),
    outOf,
    hurdle: numberOrNull(raw['hurdle'], 0, 100),
    guess: numberOrNull(raw['guess'], 0, 100),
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
