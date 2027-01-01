import { Fraction } from './fraction';
import {
  averageOf,
  canMissHurdle,
  gpa,
  gradeFor,
  markRange,
  missedHurdle,
  needForMark,
  needForWam,
  passedHurdle,
  resultFor,
  resultFromTasks,
  unitProgress,
  unitResult,
  wam,
} from './grade-math';
import { CountedUnit, Task } from './grade-math.types';

const task = (
  weight: number,
  mark: number | null = null,
  outOf = 100,
  hurdle: number | null = null
): Task => ({ weight, marks: [mark], outOf, hurdle });

const quizzes = (
  weight: number,
  marks: Task['marks'],
  hurdle: number | null = null
): Task => ({ weight, marks, outOf: 10, hurdle });

const unit = (mark: number, level = 2, creditPoints = 6): CountedUnit => ({
  level,
  creditPoints,
  result: resultFor(mark),
});

const average = (need: ReturnType<typeof needForMark>) =>
  need?.status === 'needed' ? need.average.ceil(3) : need?.status;

const RUNS = 2000;
function randomFrom(seed: number) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) =>
    min + Math.floor(next() * (max - min + 1));
  return {
    int,
    chance: (p: number) => next() < p,
    pick: <T>(items: readonly T[]) => items[int(0, items.length - 1)],
  };
}
type Random = ReturnType<typeof randomFrom>;

function randomTasks(random: Random, hurdles: boolean): Task[] {
  const count = random.int(2, 6);
  let left = 1000;
  return Array.from({ length: count }, (_, i) => {
    const weight = i === count - 1 ? left : random.int(0, left);
    left -= weight;
    const outOf = random.pick([7, 15, 20, 33, 60, 100]);
    return {
      weight: weight / 10,
      marks: Array.from({ length: random.pick([1, 1, 3, 12]) }, () =>
        random.chance(0.5) ? random.int(0, outOf * 10) / 10 : null
      ),
      outOf,
      hurdle: hurdles && random.chance(0.3) ? random.int(1, 80) : null,
    };
  });
}

const sit = (tasks: Task[], percent: Fraction): Task[] =>
  tasks.map(({ marks, outOf, hurdle, ...task }) => {
    const open = marks.filter((mark) => mark === null).length;
    const points = marks.reduce<number>((sum, mark) => sum + (mark ?? 0), 0);
    const short = (hurdle ?? 0) * outOf * marks.length - points * 100;
    const forHurdle = Math.ceil((short / open) * 1e6) / 1e6;
    const rest = Math.max(percent.ceil(6) * outOf, forHurdle);
    return {
      ...task,
      hurdle,
      outOf: outOf * 100,
      marks: marks.map((mark) =>
        mark === null ? Math.min(rest, outOf * 100) : mark * 100
      ),
    };
  });

const randomUnits = (random: Random, most: number) =>
  Array.from({ length: random.int(1, most) }, () =>
    unit(random.int(0, 100), random.int(1, 5), random.pick([3, 6, 12, 24]))
  );

describe('grade bands', () => {
  it('follows the grading schema at every edge', () => {
    const edges: [number, string][] = [
      [100, 'HD'],
      [80, 'HD'],
      [79, 'D'],
      [70, 'D'],
      [69, 'C'],
      [60, 'C'],
      [59, 'P'],
      [50, 'P'],
      [49, 'N'],
      [0, 'N'],
    ];
    for (const [mark, grade] of edges)
      expect(gradeFor(mark)).toBe(grade as never);
  });

  it('rounds the unit total like the procedure’s own example', () => {
    const mark = (total: number) => unitResult(Fraction.of(total), false).mark;
    expect(mark(79.01)).toBe(79);
    expect(mark(79.49)).toBe(79);
    expect(mark(79.5)).toBe(80);
    expect(mark(79.99)).toBe(80);
  });

  it('gives a missed hurdle 45 NH, or the lower mark and an N', () => {
    const missed = (total: number) => unitResult(Fraction.of(total), true);
    expect(missed(83)).toEqual({ mark: 45, grade: 'NH' });
    expect(missed(45)).toEqual({ mark: 45, grade: 'NH' });
    expect(missed(44)).toEqual({ mark: 44, grade: 'N' });
    expect(missed(44.5)).toEqual({ mark: 45, grade: 'NH' });
  });
});

describe('unit result from tasks', () => {
  it('adds the weighted marks', () => {
    const tasks = [task(20, 17, 20), task(30, 21, 30), task(50, 40, 50)];
    expect(resultFromTasks(tasks)).toEqual({ mark: 78, grade: 'D' });
  });

  it('gives the HD that floating point would miss', () => {
    const tasks = [task(10, 15, 20), task(10, 17, 25), task(80, 81.5)];
    const float = tasks.reduce(
      (sum, { marks, outOf, weight }) =>
        sum + ((marks[0] ?? 0) / outOf) * weight,
      0
    );
    expect(float).toBeLessThan(79.5);
    expect(resultFromTasks(tasks)).toEqual({ mark: 80, grade: 'HD' });
  });

  it('waits for every task and for weights of exactly 100', () => {
    expect(resultFromTasks([])).toBeNull();
    expect(resultFromTasks([task(50, 40), task(50)])).toBeNull();
    expect(resultFromTasks([task(99.9, 40)])).toBeNull();
    expect(resultFromTasks([task(60, 40), task(60, 40)])).toBeNull();
    expect(resultFromTasks([task(33.3, 50), task(66.7, 50)])?.mark).toBe(50);
  });

  it('does not wait for a mark on a row that is worth nothing', () => {
    expect(resultFromTasks([task(100, 90), task(0)])?.mark).toBe(90);
  });

  it('waits for a hurdle that carries no weight', () => {
    expect(resultFromTasks([task(100, 90), task(0, null, 1, 100)])).toBeNull();
    expect(resultFromTasks([task(100, 90), task(0, 0, 1, 100)])).toEqual({
      mark: 45,
      grade: 'NH',
    });
    expect(resultFromTasks([task(100, 90), task(0, 1, 1, 100)])?.mark).toBe(90);
  });
});

describe('needForMark', () => {
  it('counts the rounding: 69.5 is enough for a D', () => {
    expect(average(needForMark([task(50, 60), task(50)], 70))).toBe(79);
  });

  it('averages over everything still to come, listed or not', () => {
    const listed = [task(40, 50), task(30), task(30)];
    expect(average(needForMark(listed, 50))).toBe(49.167);
    expect(average(needForMark([task(40, 50)], 50))).toBe(49.167);
  });

  it('says when it is certain and when it is out of reach', () => {
    const tasks = [task(80, 90), task(20)];
    expect(needForMark(tasks, 70)).toEqual({ status: 'certain' });
    expect(needForMark([task(80, 30), task(20)], 50)).toEqual({
      status: 'impossible',
      best: 44,
    });
  });

  it('asks for exactly 100 per cent before it calls it impossible', () => {
    expect(average(needForMark([task(50, 59), task(50)], 80))).toBe(100);
    expect(needForMark([task(50, 58.9), task(50)], 80)?.status).toBe(
      'impossible'
    );
  });

  it('cannot reach a pass once a hurdle is missed', () => {
    const tasks = [task(40, 40, 100, 50), task(60)];
    expect(needForMark(tasks, 50)).toEqual({ status: 'impossible', best: 45 });
  });

  it('is not certain while a hurdle is open', () => {
    const tasks = [task(80, 90), task(20, null, 100, 50)];
    expect(average(needForMark(tasks, 70))).toBe(50);
    const passFail = [task(100, 90), task(0, null, 1, 100)];
    expect(average(needForMark(passFail, 70))).toBe(0);
  });

  it('lifts the average when hurdle minimums ask for more than the target', () => {
    const tasks = [task(50, 90), task(20, null, 100, 80), task(30)];
    expect(average(needForMark(tasks, 50))).toBe(32);
    expect(average(needForMark(tasks, 80))).toBe(69);
  });

  it('waits for a hurdle whose minimum is not known', () => {
    const tasks = [task(80, 90), task(20, null, 100, 0)];
    expect(average(needForMark(tasks, 70))).toBe(0);
    const known = task(20, null, 100, 50);
    const unknown = quizzes(20, [10, null], 0);
    const both = [task(60, 90), known, unknown];
    expect(average(needForMark(both, 50))).toBe(33.334);
  });

  it('has no answer for weights over 100', () => {
    expect(needForMark([task(60), task(60)], 50)).toBeNull();
  });

  it('works for random units: sitting the answer reaches the grade, less does not', () => {
    const random = randomFrom(231);
    const seen = { certain: 0, impossible: 0, needed: 0 };

    for (let run = 0; run < RUNS; run++) {
      const tasks = randomTasks(random, run % 2 === 0);
      const target = random.pick([50, 60, 70, 80, random.int(50, 100)]);
      const need = needForMark(tasks, target)!;
      const context = JSON.stringify({ run, target, tasks });
      seen[need.status]++;

      const markAt = (percent: Fraction) =>
        resultFromTasks(sit(tasks, percent))!.mark;
      const zero = Fraction.ZERO;
      const full = Fraction.of(100);

      if (need.status === 'certain') {
        const worst = tasks.map((t) => ({
          ...t,
          marks: t.marks.map((mark) => mark ?? 0),
        }));
        expect(resultFromTasks(worst)!.mark)
          .withContext(context)
          .toBeGreaterThanOrEqual(target);
      } else if (need.status === 'impossible') {
        expect(markAt(full)).withContext(context).toBe(need.best);
        expect(need.best).withContext(context).toBeLessThan(target);
      } else {
        expect(full.atLeast(need.average)).withContext(context).toBeTrue();
        expect(markAt(need.average))
          .withContext(context)
          .toBeGreaterThanOrEqual(target);

        const { open } = unitProgress(tasks);
        const less = need.average.minus(Fraction.of(0.001));
        if (open.isZero() || !less.atLeast(zero)) continue;
        const hurdles = tasks.some((t) => t.marks.includes(null) && t.hurdle);
        if (!hurdles) {
          expect(markAt(less.minus(Fraction.of(1e-6))))
            .withContext(context)
            .toBeLessThan(target);
        }
      }
    }
    expect(Math.min(...Object.values(seen))).toBeGreaterThan(50);
  });

  it('finds the lowest average that also clears open hurdles', () => {
    const random = randomFrom(8);
    for (let run = 0; run < RUNS; run++) {
      const tasks = randomTasks(random, true);
      const need = needForMark(tasks, 50)!;
      if (need.status !== 'needed') continue;

      const sat = tasks.map((t) => ({
        ...t,
        marks: t.marks.map((mark) => mark ?? random.int(0, t.outOf)),
      }));
      if (resultFromTasks(sat)!.mark < 50) continue;
      const { open, earned } = unitProgress(tasks);
      if (open.isZero()) continue;
      const got = unitProgress(sat)
        .earned.minus(earned)
        .times(Fraction.of(100))
        .over(open);
      expect(got.atLeast(need.average))
        .withContext(JSON.stringify({ run, tasks, sat }))
        .toBeTrue();
    }
  });
});

describe('an assessment with several marks', () => {
  it('counts every mark as an equal part of its weight', () => {
    const started = quizzes(20, [9, null, 8, null]);
    expect(markRange([task(80, 50), started])).toEqual({ low: 49, high: 59 });
    expect(average(needForMark([task(80, 50), started], 50))).toBe(10);
    expect(resultFromTasks([task(80, 50), started])).toBeNull();
    const full = quizzes(20, [9, 10, 8, 7]);
    expect(resultFromTasks([task(80, 50), full])?.mark).toBe(57);
  });

  it('averages the marks that are in', () => {
    expect(averageOf(quizzes(20, [9, null, 7.5, 0]))?.round(1)).toBe(55);
    expect(averageOf(quizzes(20, [null, null]))).toBeNull();
  });

  it('asks the rest for what its hurdle still misses', () => {
    const started = quizzes(20, [10, null, null, null], 50);
    expect(average(needForMark([task(80, 90), started], 50))).toBe(33.334);
    expect(markRange([task(80, 90), started]).low).toBe(45);
  });

  it('has passed its hurdle once zeros can not change that', () => {
    const safe = quizzes(20, [10, 10, null, null], 50);
    expect(needForMark([task(80, 90), safe], 50)?.status).toBe('certain');
    expect(markRange([task(80, 90), safe])).toEqual({ low: 82, high: 92 });
  });

  it('has missed its hurdle once full marks can not save it', () => {
    const lost = quizzes(20, [0, 0, 1, null], 50);
    expect(needForMark([task(80, 90), lost], 50)).toEqual({
      status: 'impossible',
      best: 45,
    });
  });
});

describe('a hurdle whose minimum is not known', () => {
  it('is passed for sure with full marks, and missed for sure with none', () => {
    const says = (mark: number | null) => {
      const exam = task(40, mark, 100, 0);
      return [passedHurdle(exam), missedHurdle(exam), canMissHurdle(exam)];
    };
    expect(says(null)).toEqual([false, false, true]);
    expect(says(0)).toEqual([false, true, true]);
    expect(says(1)).toEqual([false, false, false]);
    expect(says(99)).toEqual([false, false, false]);
    expect(says(100)).toEqual([true, false, false]);
  });

  it('counts as passed once its mark is in, unless that is zero', () => {
    const result = (mark: number) =>
      resultFromTasks([task(60, 90), task(40, mark, 100, 0)]);
    expect(result(20)).toEqual({ mark: 62, grade: 'C' });
    expect(result(0)).toEqual({ mark: 45, grade: 'NH' });
  });
});

describe('markRange', () => {
  it('runs from nothing more to everything more', () => {
    expect(markRange([])).toEqual({ low: 0, high: 100 });
    expect(markRange([task(60, 50), task(40)])).toEqual({ low: 30, high: 70 });
    expect(markRange([task(60, 50)])).toEqual({ low: 30, high: 70 });
  });

  it('stops at 45 once a hurdle is missed, or could be', () => {
    const missed = [task(40, 10, 100, 50), task(60)];
    expect(markRange(missed)).toEqual({ low: 4, high: 45 });
    const open = [task(80, 90), task(20, null, 100, 50)];
    expect(markRange(open)).toEqual({ low: 45, high: 92 });
    open[1].hurdle = 0;
    expect(markRange(open)).toEqual({ low: 45, high: 92 });
  });

  it('knows nothing from weights over 100', () => {
    expect(markRange([task(60, 50), task(60)])).toEqual({ low: 0, high: 100 });
  });
});

describe('wam', () => {
  it('counts level 1 units half', () => {
    expect(wam([unit(60, 1), unit(90, 2)])).toBe(80);
    expect(wam([unit(60, 3), unit(90, 2)])).toBe(75);
    expect(wam([unit(60, 0), unit(90, 2)])).toBe(75);
  });

  it('weights by credit points and keeps three decimals', () => {
    expect(wam([unit(70, 2, 12), unit(81, 3, 6)])).toBe(73.667);
  });

  it('is null with nothing to count', () => {
    expect(wam([])).toBeNull();
    expect(wam([unit(80, 2, 0)])).toBeNull();
  });

  it('matches a whole-number check on random records', () => {
    const random = randomFrom(4);
    for (let run = 0; run < RUNS; run++) {
      const units = randomUnits(random, 30);
      let points = 0;
      let weight = 0;
      for (const { level, creditPoints, result } of units) {
        const share = creditPoints * (level === 1 ? 1 : 2);
        points += share * result.mark;
        weight += share;
      }
      const thousandths = Math.floor((2000 * points + weight) / (2 * weight));
      expect(wam(units)).toBe(thousandths / 1000);
    }
  });
});

describe('gpa', () => {
  it('uses the four point scale without the level weighting', () => {
    const marks = [85, 75, 65, 55, 30];
    expect(marks.map((mark) => gpa([unit(mark)], 'gpa'))).toEqual([
      4, 3, 2, 1, 0.3,
    ]);
    expect(gpa([unit(85, 1), unit(55, 3)], 'gpa')).toBe(2.5);
    expect(gpa([unit(85, 1, 12), unit(30, 3, 6)], 'gpa')).toBe(2.767);
  });

  it('uses the Malaysian values for the CGPA', () => {
    const cgpa = (result: CountedUnit['result']) =>
      gpa([{ level: 2, creditPoints: 6, result }], 'cgpa');
    expect([85, 75, 65, 55, 30].map((mark) => cgpa(resultFor(mark)))).toEqual([
      4, 3.67, 2.85, 2.15, 1.15,
    ]);
    expect(cgpa({ mark: 45, grade: 'NH' })).toBe(1.15);
    expect(cgpa({ mark: 0, grade: 'WN' })).toBe(0);
    expect(gpa([unit(75), unit(65)], 'cgpa')).toBe(3.26);
  });

  it('separates a hurdle fail from a withdrawn fail', () => {
    const failed = (grade: 'NH' | 'WN', mark: number): CountedUnit => ({
      level: 2,
      creditPoints: 6,
      result: { mark, grade },
    });
    expect(gpa([failed('NH', 45)], 'gpa')).toBe(0.3);
    expect(gpa([failed('WN', 0)], 'gpa')).toBe(0);
    expect(wam([failed('WN', 0), unit(80)])).toBe(40);
  });

  it('is null with nothing to count', () => {
    expect(gpa([], 'gpa')).toBeNull();
  });
});

describe('needForWam', () => {
  const next = { level: 2, creditPoints: 6, low: 0, high: 100 };

  it('solves for the units still to come', () => {
    const need = needForWam([unit(70), unit(70)], [next], 75);
    expect(need.status === 'needed' && need.average.ceil(1)).toBe(85);
  });

  it('says when it is certain and when it is out of reach', () => {
    expect(needForWam([unit(90), unit(90)], [next], 60).status).toBe('certain');
    expect(needForWam([unit(50), unit(50)], [next], 75)).toEqual({
      status: 'impossible',
      best: 66.667,
    });
    expect(needForWam([unit(74)], [], 75)).toEqual({
      status: 'impossible',
      best: 74,
    });
  });

  it('knows how far an open unit can still go', () => {
    const capped = { ...next, low: 0, high: 40 };
    expect(needForWam([unit(70)], [capped], 70)).toEqual({
      status: 'impossible',
      best: 55,
    });
    expect(needForWam([unit(70)], [{ ...next, low: 60 }], 65).status).toBe(
      'certain'
    );
  });

  it('agrees with the three decimals of the WAM', () => {
    const need = needForWam([unit(50), unit(50)], [next], 66.667);
    expect(need.status === 'needed' && need.average.ceil(1)).toBe(100);
    expect(needForWam([unit(50), unit(50)], [next], 66.668).status).toBe(
      'impossible'
    );
    const finer = needForWam([unit(75), unit(75)], [next], 75.0004);
    expect(finer.status === 'needed' && finer.average.ceil(1)).toBe(75.1);
  });

  it('works for random records: the answer reaches the target, less does not', () => {
    const random = randomFrom(17);
    const seen = { certain: 0, impossible: 0, needed: 0 };

    for (let run = 0; run < RUNS; run++) {
      const done = randomUnits(random, 12);
      const toCome = randomUnits(random, 12).map((u) => {
        const low = random.chance(0.5) ? 0 : random.int(0, 60);
        return { ...u, low, high: random.int(low, 100) };
      });
      const target = random.int(400, 900) / 10;
      const need = needForWam(done, toCome, target);
      const context = JSON.stringify({ run, target, done, toCome });
      seen[need.status]++;

      const wamWith = (markOf: (u: (typeof toCome)[number]) => number) =>
        wam([
          ...done,
          ...toCome.map((u) => ({ ...u, result: resultFor(markOf(u)) })),
        ])!;
      const wamAt = (mark: number) => wamWith(() => mark);

      if (need.status === 'certain') {
        expect(wamWith((u) => u.low))
          .withContext(context)
          .toBeGreaterThanOrEqual(target);
      } else if (need.status === 'impossible') {
        expect(wamWith((u) => u.high))
          .withContext(context)
          .toBe(need.best);
        expect(need.best).withContext(context).toBeLessThan(target);
      } else {
        expect(wamWith((u) => u.high))
          .withContext(context)
          .toBeGreaterThanOrEqual(target);
        expect(wamWith((u) => u.low))
          .withContext(context)
          .toBeLessThan(target);
        expect(wamAt(need.average.ceil(1)))
          .withContext(context)
          .toBeGreaterThanOrEqual(target);
        const less = need.average.ceil(6) - 0.2;
        if (less >= 0) {
          expect(wamAt(less)).withContext(context).toBeLessThan(target);
        }
      }
    }
    expect(Math.min(...Object.values(seen))).toBeGreaterThan(50);
  });
});
