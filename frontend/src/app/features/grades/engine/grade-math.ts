import { Fraction } from './fraction';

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

export type BandGrade = (typeof BANDS)[number]['grade'];
export type Grade = BandGrade | (typeof SET_FAILS)[number]['grade'];
export type GpaScale = 'gpa' | 'cgpa';

export interface Task {
  weight: number;
  mark: number | null;
  outOf: number;
  hurdle: number | null;
}

export interface Result {
  mark: number;
  grade: Grade;
}

export interface CountedUnit {
  level: number;
  creditPoints: number;
  result: Result;
}

export interface OpenUnit {
  level: number;
  creditPoints: number;
  low: number;
  high: number;
}

export type Need =
  | { status: 'certain' }
  | { status: 'impossible'; best: number }
  | { status: 'needed'; average: Fraction };

const HUNDRED = Fraction.of(100);
const HALF = Fraction.of(0.5);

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

const isOpen = (task: Task) => task.mark === null;

const percentOf = (task: Task): Fraction =>
  Fraction.of(task.mark ?? 0)
    .times(HUNDRED)
    .over(Fraction.of(task.outOf));

const missedHurdle = (task: Task): boolean =>
  !isOpen(task) &&
  task.hurdle !== null &&
  !percentOf(task).atLeast(Fraction.of(task.hurdle));

export function unitProgress(tasks: Task[]) {
  const weights = Fraction.sum(tasks.map((task) => Fraction.of(task.weight)));
  const marked = tasks.filter((task) => !isOpen(task));
  return {
    earned: Fraction.sum(
      marked.map((task) =>
        percentOf(task).times(Fraction.of(task.weight)).over(HUNDRED)
      )
    ),
    open: HUNDRED.minus(
      Fraction.sum(marked.map((task) => Fraction.of(task.weight)))
    ),
    weights,
    hurdleMissed: tasks.some(missedHurdle),
    complete:
      weights.minus(HUNDRED).isZero() && tasks.every((task) => !isOpen(task)),
  };
}

export function resultFromTasks(tasks: Task[]): Result | null {
  const { earned, hurdleMissed, complete } = unitProgress(tasks);
  return complete ? unitResult(earned, hurdleMissed) : null;
}

export function markRange(tasks: Task[]): { low: number; high: number } {
  const { earned, open, weights, hurdleMissed } = unitProgress(tasks);
  if (!HUNDRED.atLeast(weights)) return { low: 0, high: 100 };
  const canMiss = tasks.some((task) => isOpen(task) && (task.hurdle ?? 0) > 0);
  return {
    low: unitResult(earned, hurdleMissed || canMiss).mark,
    high: unitResult(earned.plus(open), hurdleMissed).mark,
  };
}

export function needForMark(tasks: Task[], target: number): Need | null {
  const { earned, open, weights, hurdleMissed } = unitProgress(tasks);
  if (!HUNDRED.atLeast(weights)) return null;
  if (hurdleMissed) {
    return { status: 'impossible', best: markRange(tasks).high };
  }

  const openHurdles = tasks.filter(
    (task) => isOpen(task) && (task.hurdle ?? 0) > 0
  );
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
          Fraction.of(task.weight).times(Fraction.of(task.hurdle!))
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
