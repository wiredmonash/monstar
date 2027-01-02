import { Fraction } from './fraction';
import {
  BandGrade,
  CountedUnit,
  GpaScale,
  Grade,
  Need,
  OpenUnit,
  Result,
  Task,
} from './grade-math.types';

export const BANDS = [
  { grade: 'HD', from: 80, gpa: 4, cgpa: 4 },
  { grade: 'D', from: 70, gpa: 3, cgpa: 3.67 },
  { grade: 'C', from: 60, gpa: 2, cgpa: 2.85 },
  { grade: 'P', from: 50, gpa: 1, cgpa: 2.15 },
  { grade: 'N', from: 0, gpa: 0.3, cgpa: 1.15 },
] as const;

export const SET_FAILS = [
  { grade: 'NH', mark: 45, gpa: 0.3, cgpa: 1.15 },
  { grade: 'WN', mark: 0, gpa: 0, cgpa: 0 },
] as const;

const HUNDRED = Fraction.of(100);
const HALF = Fraction.of(0.5);
const STRICTEST_MINIMUM = 100;
const MILDEST_MINIMUM = 0.01;

export const gradeFor = (mark: number): BandGrade =>
  BANDS.find((band) => mark >= band.from)!.grade;

export const resultFor = (mark: number): Result => ({
  mark,
  grade: gradeFor(mark),
});

export function unitResult(total: Fraction, hurdleMissed: boolean): Result {
  const mark = total.round();
  return hurdleMissed && mark >= 45
    ? { mark: 45, grade: 'NH' }
    : resultFor(mark);
}

export const isOpen = (task: Task) => task.marks.includes(null);

const percentIf = (task: Task, rest: number): Fraction =>
  Fraction.of(task.marks.reduce<number>((sum, mark) => sum + (mark ?? rest), 0))
    .times(HUNDRED)
    .over(Fraction.of(task.outOf * task.marks.length));

export function averageOf(task: Task): Fraction | null {
  const marks = task.marks.filter((mark) => mark !== null);
  return marks.length === 0 ? null : percentIf({ ...task, marks }, 0);
}

const reaches = (task: Task, rest: number, minimum: number): boolean =>
  percentIf(task, rest).atLeast(Fraction.of(minimum));

export const passedHurdle = (task: Task): boolean =>
  task.hurdle !== null && reaches(task, 0, task.hurdle || STRICTEST_MINIMUM);

export const missedHurdle = (task: Task): boolean =>
  task.hurdle !== null &&
  !reaches(task, task.outOf, task.hurdle || MILDEST_MINIMUM);

export const canMissHurdle = (task: Task): boolean =>
  isOpen(task)
    ? task.hurdle !== null && !passedHurdle(task)
    : missedHurdle(task);

function openWeight({ weight, marks }: Task): Fraction {
  const open = marks.filter((mark) => mark === null).length;
  return Fraction.of(weight * open).over(Fraction.of(marks.length));
}

export function unitProgress(tasks: Task[]) {
  const weights = Fraction.sum(tasks.map((task) => Fraction.of(task.weight)));
  return {
    earned: Fraction.sum(
      tasks.map((task) =>
        percentIf(task, 0).times(Fraction.of(task.weight)).over(HUNDRED)
      )
    ),
    open: HUNDRED.minus(weights).plus(Fraction.sum(tasks.map(openWeight))),
    weights,
    hurdleMissed: tasks.some(missedHurdle),
    complete:
      weights.minus(HUNDRED).isZero() &&
      tasks.every(
        (task) => !isOpen(task) || (task.weight === 0 && task.hurdle === null)
      ),
  };
}

export function resultFromTasks(tasks: Task[]): Result | null {
  const { earned, hurdleMissed, complete } = unitProgress(tasks);
  return complete ? unitResult(earned, hurdleMissed) : null;
}

export function markRange(tasks: Task[]): { low: number; high: number } {
  const { earned, open, weights, hurdleMissed } = unitProgress(tasks);
  if (!HUNDRED.atLeast(weights)) return { low: 0, high: 100 };
  return {
    low: unitResult(earned, tasks.some(canMissHurdle)).mark,
    high: unitResult(earned.plus(open), hurdleMissed).mark,
  };
}

export function needForMark(tasks: Task[], target: number): Need | null {
  const { earned, open, weights, hurdleMissed } = unitProgress(tasks);
  if (!HUNDRED.atLeast(weights)) return null;
  if (hurdleMissed) {
    return { status: 'impossible', best: markRange(tasks).high };
  }

  const openHurdles = tasks.filter(canMissHurdle);
  const goal = Fraction.of(target).minus(HALF);
  const need = averageNeeded(earned, open, goal);
  if (need === 'impossible') {
    return { status: 'impossible', best: earned.plus(open).round() };
  }
  if (openHurdles.length === 0) {
    return need === 'certain'
      ? { status: 'certain' }
      : { status: 'needed', average: need };
  }

  const forHurdles = open.isZero()
    ? Fraction.ZERO
    : Fraction.sum(
        openHurdles.map((task) =>
          Fraction.max(
            Fraction.ZERO,
            Fraction.of(task.hurdle ?? 0).minus(percentIf(task, 0))
          ).times(Fraction.of(task.weight))
        )
      ).over(open);
  return {
    status: 'needed',
    average: need === 'certain' ? forHurdles : Fraction.max(need, forHurdles),
  };
}

export const wamWeight = (level: number, creditPoints: number): Fraction =>
  Fraction.of(creditPoints).times(level === 1 ? HALF : Fraction.of(1));

const wamParts = (units: CountedUnit[]) => {
  const weights = units.map((unit) => wamWeight(unit.level, unit.creditPoints));
  return {
    weight: Fraction.sum(weights),
    points: Fraction.sum(
      units.map((unit, i) => weights[i].times(Fraction.of(unit.result.mark)))
    ),
  };
};

export function wam(units: CountedUnit[]): number | null {
  const { weight, points } = wamParts(units);
  return weight.isZero() ? null : points.over(weight).round(3);
}

export function gpa(units: CountedUnit[], scale: GpaScale): number | null {
  const points = Fraction.sum(
    units.map((unit) => Fraction.of(unit.creditPoints))
  );
  if (points.isZero()) return null;
  const valueOf = (grade: Grade) =>
    [...BANDS, ...SET_FAILS].find((row) => row.grade === grade)![scale];
  return Fraction.sum(
    units.map((unit) =>
      Fraction.of(valueOf(unit.result.grade)).times(
        Fraction.of(unit.creditPoints)
      )
    )
  )
    .over(points)
    .round(3);
}

export function needForWam(
  done: CountedUnit[],
  toCome: OpenUnit[],
  target: number
): Need {
  const { weight, points } = wamParts(done);
  const weights = toCome.map((unit) =>
    wamWeight(unit.level, unit.creditPoints)
  );
  const open = Fraction.sum(weights);
  const total = weight.plus(open);
  const pointsAt = (end: 'low' | 'high') =>
    points.plus(
      Fraction.sum(
        toCome.map((unit, i) => weights[i].times(Fraction.of(unit[end])))
      )
    );
  const shown = Fraction.of(Fraction.of(target).ceil(3));
  const goal = shown.minus(Fraction.of(0.0005)).times(total);

  if (pointsAt('low').atLeast(goal)) return { status: 'certain' };
  const most = pointsAt('high');
  if (!most.atLeast(goal)) {
    return { status: 'impossible', best: most.over(total).round(3) };
  }
  return { status: 'needed', average: goal.minus(points).over(open) };
}

function averageNeeded(
  earned: Fraction,
  open: Fraction,
  goal: Fraction
): Fraction | 'certain' | 'impossible' {
  if (earned.atLeast(goal)) return 'certain';
  if (!earned.plus(open).atLeast(goal)) return 'impossible';
  return goal.minus(earned).times(HUNDRED).over(open);
}
