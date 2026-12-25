import { Fraction } from './fraction';

/**
 * How Monash turns assessment marks into unit grades, a WAM and a GPA.
 *
 * Rules, all read on 25 December 2026:
 * - Grades, WAM and GPA: Grading Schema Procedure, version 4.0
 *   https://publicpolicydms.monash.edu/Monash/documents/1935755
 * - Rounding of unit marks: Marking and Feedback Procedure, clause 4.8
 *   https://publicpolicydms.monash.edu/Monash/documents/1935752
 * - Failed hurdles: Assessment Regime Procedure, clause 4.5
 *   https://publicpolicydms.monash.edu/Monash/documents/1935756
 * - Credit and exemptions: Credit Procedure, clauses 1.11 and 1.13
 *   https://publicpolicydms.monash.edu/Monash/documents/1935759
 */

/** Grades with a mark, best first. `cgpa` replaces the GPA value in Malaysia. */
export const BANDS = [
  { grade: 'HD', from: 80, gpa: 4, cgpa: 4 },
  { grade: 'D', from: 70, gpa: 3, cgpa: 3.67 },
  { grade: 'C', from: 60, gpa: 2, cgpa: 2.85 },
  { grade: 'P', from: 50, gpa: 1, cgpa: 2.15 },
  { grade: 'N', from: 0, gpa: 0.3, cgpa: 1.15 },
] as const;

/** Fails that carry a set mark: a missed hurdle and a late withdrawal. */
export const SET_FAILS = [
  { grade: 'NH', mark: 45, gpa: 0.3, cgpa: 1.15 },
  { grade: 'WN', mark: 0, gpa: 0, cgpa: 0 },
] as const;

export type BandGrade = (typeof BANDS)[number]['grade'];
export type Grade = BandGrade | (typeof SET_FAILS)[number]['grade'];
export type GpaScale = 'gpa' | 'cgpa';

/** One assessment task. A task with no mark is still to come. */
export interface Task {
  /** Share of the unit, in per cent. A hurdle can have a weight of 0. */
  weight: number;
  mark: number | null;
  outOf: number;
  /** The per cent this task needs for its hurdle, or null if it is not one. */
  hurdle: number | null;
}

export interface Result {
  mark: number;
  grade: Grade;
}

/** A unit that counts: its result and how much it counts for. */
export interface CountedUnit {
  level: number;
  creditPoints: number;
  result: Result;
}

/** A unit still to come, and the lowest and highest marks it can end on. */
export interface OpenUnit {
  level: number;
  creditPoints: number;
  low: number;
  high: number;
}

/** What the work still to come has to average for a goal. */
export type Need =
  | { status: 'certain' }
  /** `best` is the highest mark or WAM still possible. */
  | { status: 'impossible'; best: number }
  /** `average` is a per cent, weighted like the marks themselves. */
  | { status: 'needed'; average: Fraction };

const HUNDRED = Fraction.of(100);
const HALF = Fraction.of(0.5);

export const gradeFor = (mark: number): BandGrade =>
  BANDS.find((band) => mark >= band.from)!.grade;

export const resultFor = (mark: number): Result => ({
  mark,
  grade: gradeFor(mark),
});

/** The result of a unit with this exact total. Marks round to whole numbers. */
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

/** Where a unit stands on the tasks marked so far. */
export function unitProgress(tasks: Task[]) {
  const weights = Fraction.sum(tasks.map((task) => Fraction.of(task.weight)));
  const marked = tasks.filter((task) => !isOpen(task));
  return {
    /** Points out of 100 already in the bank. */
    earned: Fraction.sum(
      marked.map((task) =>
        percentOf(task).times(Fraction.of(task.weight)).over(HUNDRED)
      )
    ),
    /** Weight still to come, with any weight that no task covers yet. */
    open: HUNDRED.minus(
      Fraction.sum(marked.map((task) => Fraction.of(task.weight)))
    ),
    /** What all the weights add up to. Only 100 is a whole unit. */
    weights,
    hurdleMissed: tasks.some(missedHurdle),
    complete:
      weights.minus(HUNDRED).isZero() && tasks.every((task) => !isOpen(task)),
  };
}

/** The unit's result, or null until every task has a mark. */
export function resultFromTasks(tasks: Task[]): Result | null {
  const { earned, hurdleMissed, complete } = unitProgress(tasks);
  return complete ? unitResult(earned, hurdleMissed) : null;
}

/**
 * The lowest and highest marks a unit can still end on. The marks so far say
 * nothing while the weights add up to more than 100.
 */
export function markRange(tasks: Task[]): { low: number; high: number } {
  const { earned, open, weights, hurdleMissed } = unitProgress(tasks);
  if (!HUNDRED.atLeast(weights)) return { low: 0, high: 100 };
  const canMiss = tasks.some((task) => isOpen(task) && (task.hurdle ?? 0) > 0);
  return {
    low: unitResult(earned, hurdleMissed || canMiss).mark,
    high: unitResult(earned.plus(open), hurdleMissed).mark,
  };
}

/**
 * What the open tasks must average for a unit mark of at least `target`, which
 * must be a pass. Null when the weights add up to more than 100.
 *
 * An open hurdle must also reach its own minimum. The average is never below
 * what the minimums add up to, but a hurdle's own minimum can sit above the
 * average, so show the two together.
 */
export function needForMark(tasks: Task[], target: number): Need | null {
  const { earned, open, weights, hurdleMissed } = unitProgress(tasks);
  if (!HUNDRED.atLeast(weights)) return null;
  if (hurdleMissed) {
    return { status: 'impossible', best: markRange(tasks).high };
  }

  const openHurdles = tasks.filter(
    (task) => isOpen(task) && (task.hurdle ?? 0) > 0
  );
  // Rounding lifts a total of 69.5 to 70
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

/** Level 1 units count half towards the WAM. */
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

/** The WAM to three decimal places, or null with nothing to count. */
export function wam(units: CountedUnit[]): number | null {
  const { weight, points } = wamParts(units);
  return weight.isZero() ? null : points.over(weight).round(3);
}

/** The GPA to three decimal places. Unit level does not matter here. */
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

/**
 * What the marks of the units still to come must average for a WAM of at least
 * `target`. The average is weighted like the WAM.
 */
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
  // The WAM has three decimals, so 66.6665 already counts as 66.667
  const shown = Fraction.of(Fraction.of(target).ceil(3));
  const goal = shown.minus(Fraction.of(0.0005)).times(total);

  if (pointsAt('low').atLeast(goal)) return { status: 'certain' };
  const most = pointsAt('high');
  if (!most.atLeast(goal)) {
    return { status: 'impossible', best: most.over(total).round(3) };
  }
  return { status: 'needed', average: goal.minus(points).over(open) };
}

/** The per cent that `open` weight must average to lift `earned` to `goal`. */
function averageNeeded(
  earned: Fraction,
  open: Fraction,
  goal: Fraction
): Fraction | 'certain' | 'impossible' {
  if (earned.atLeast(goal)) return 'certain';
  if (!earned.plus(open).atLeast(goal)) return 'impossible';
  return goal.minus(earned).times(HUNDRED).over(open);
}
