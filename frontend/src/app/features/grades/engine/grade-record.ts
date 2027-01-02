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
  removed: [],
};

export const BLANK = { tasks: [], mark: null, outcome: null, guess: null };

export const isOnlyReviewed = (unit: RecordUnit): boolean =>
  unit.id === unit.code &&
  unit.tasks.length === 0 &&
  unit.mark === null &&
  unit.outcome === null &&
  unit.guess === null;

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
  const done: (SizedUnit & CountedUnit)[] = [];
  const open: SizedUnit[] = [];
  const guessed: (SizedUnit & CountedUnit)[] = [];
  for (const unit of units) {
    const result = finalResult(unit);
    if (result === 'uncounted' || isOnlyReviewed(unit) || !isSized(unit))
      continue;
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
      canMissHurdle(other) &&
      (other !== task || !other.hurdle) &&
      !guessed.includes(other)
  );
  return { task, hurdles, guessed, rows };
}

export const MOST_UNITS = 100;
export const MOST_TASKS = 50;
export const MOST_MARKS = 50;

export const knownNumber = (value: unknown, min: number, max: number) =>
  typeof value === 'number' && value >= min && value <= max ? value : null;

export function readRecord(raw: unknown): GradeRecord {
  const record = raw as GradeRecord | null;
  if (record?.version !== 1) throw new Error('Not a grade record');
  return { ...EMPTY_RECORD, ...record };
}
