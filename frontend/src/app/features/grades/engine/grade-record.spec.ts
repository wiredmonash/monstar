import { markRange } from './grade-math';
import {
  aimAt,
  aimedMark,
  canAim,
  EMPTY_RECORD,
  finalResult,
  parseRecord,
  splitUnits,
  UNCOUNTED,
  unitNeeds,
  wamNeed,
  whatIfResult,
} from './grade-record';
import { GradeRecord, RecordTask, RecordUnit } from './grade-record.types';

const uuid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

const task = ({
  mark = null,
  ...change
}: Partial<RecordTask> & { mark?: number | null } = {}): RecordTask => ({
  id: 1,
  name: 'Task',
  weight: 100,
  marks: [mark],
  outOf: 100,
  hurdle: null,
  guess: null,
  ...change,
});

const unit = (change: Partial<RecordUnit> = {}): RecordUnit => ({
  id: uuid(1),
  code: 'FIT2004',
  name: 'Algorithms and data structures',
  level: 2,
  creditPoints: 6,
  tasks: [],
  mark: null,
  outcome: null,
  guess: null,
  ...change,
});

const record = (change: Partial<GradeRecord>): GradeRecord => ({
  ...EMPTY_RECORD,
  ...change,
});

const needs = (tasks: RecordTask[]) =>
  Object.fromEntries(
    unitNeeds(tasks)!.rows.map(({ grade, need }) => [
      grade,
      need.status === 'needed' ? need.average.ceil(1) : need.status,
    ])
  );

describe('unit results', () => {
  it('prefers an outcome, then the released mark, then the tasks', () => {
    const tasks = [task({ mark: 90 })];
    expect(finalResult(unit({ tasks }))).toEqual({ mark: 90, grade: 'HD' });
    expect(finalResult(unit({ tasks, mark: 71 }))).toEqual({
      mark: 71,
      grade: 'D',
    });
    expect(finalResult(unit({ tasks, mark: 71, outcome: 'NH' }))).toEqual({
      mark: 45,
      grade: 'NH',
    });
    for (const { value } of UNCOUNTED) {
      expect(finalResult(unit({ mark: 71, outcome: value }))).toBe('uncounted');
    }
    expect(finalResult(unit())).toBeNull();
  });

  it('uses the unit what-if until the tasks can give one', () => {
    const tasks = [task({ weight: 50, mark: 80 }), task({ id: 2, weight: 50 })];
    expect(whatIfResult(unit({ tasks, guess: 65 }))?.mark).toBe(65);
    tasks[1].guess = 60;
    expect(whatIfResult(unit({ tasks, guess: 65 }))?.mark).toBe(70);
    tasks[1].outOf = 20;
    expect(whatIfResult(unit({ tasks, guess: 65 }))?.mark).toBe(70);
  });

  it('fills only the open marks of a set with a what-if', () => {
    const quizzes = task({ marks: [9, null, 8, null], outOf: 10, guess: 60 });
    expect(whatIfResult(unit({ tasks: [quizzes] }))?.mark).toBe(73);
    expect(finalResult(unit({ tasks: [quizzes] }))).toBeNull();
    quizzes.marks = [9, 7, 8, 8];
    expect(whatIfResult(unit({ tasks: [quizzes] }))?.mark).toBe(80);
  });

  it('takes an open hurdle worth nothing as passed in a what-if only', () => {
    const tasks = [task({ mark: 80 }), task({ id: 2, weight: 0, hurdle: 50 })];
    expect(finalResult(unit({ tasks }))).toBeNull();
    expect(whatIfResult(unit({ tasks }))?.mark).toBe(80);
  });

  it('leaves uncounted units out and keeps open ones apart', () => {
    const { done, open, guessed } = splitUnits([
      unit({ mark: 70 }),
      unit({ outcome: 'CREDIT' }),
      unit({ outcome: 'WN' }),
      unit({ guess: 85 }),
      unit(),
    ]);
    expect(done.map((u) => u.result.mark)).toEqual([70, 0]);
    expect(open.length).toBe(2);
    expect(guessed.map((u) => u.result.mark)).toEqual([85]);
  });
});

describe('unitNeeds', () => {
  const half = task({ weight: 50, mark: 70 });

  it('names the one task left', () => {
    const final = task({ id: 2, weight: 50 });
    expect(unitNeeds([half, final])?.task).toBe(final);
    expect(unitNeeds([half, final])?.guessed).toEqual([]);
    expect(needs([half, final])).toEqual({ P: 29, C: 49, D: 69, HD: 89 });
  });

  it('keeps the answer still while the last slider moves', () => {
    const before = needs([half, task({ id: 2, weight: 50 })]);
    const during = needs([half, task({ id: 2, weight: 50, guess: 12 })]);
    expect(during).toEqual(before);
  });

  it('counts a what-if on another task as its mark', () => {
    const quiz = task({ id: 2, weight: 20, guess: 100 });
    const final = task({ id: 3, weight: 30 });
    expect(unitNeeds([half, quiz, final])?.task).toBe(final);
    expect(unitNeeds([half, quiz, final])?.guessed).toEqual([quiz]);
    expect(needs([half, quiz, final])['D']).toBe(48.4);
  });

  it('answers for all that is left once every slider has moved', () => {
    const quiz = task({ id: 2, weight: 20, guess: 100 });
    const final = task({ id: 3, weight: 30, guess: 10 });
    expect(unitNeeds([half, quiz, final])?.task).toBeNull();
    expect(unitNeeds([half, quiz, final])?.guessed).toEqual([]);
    expect(needs([half, quiz, final])['D']).toBe(69);
  });

  it('does not name a task while weight is missing', () => {
    const open = task({ id: 2, weight: 20 });
    expect(unitNeeds([half, open])?.task).toBeNull();
    expect(unitNeeds([half, { ...open, guess: 50 }])?.task).toBeNull();
    expect(needs([half, { ...open, guess: 50 }])['D']).toBe(81.7);
  });

  it('lists a weighted hurdle beside an average that would miss it', () => {
    const hurdle = task({ id: 2, weight: 20, hurdle: 50 });
    const rest = task({ id: 3, weight: 30 });
    expect(unitNeeds([half, hurdle, rest])?.hurdles).toEqual([hurdle]);
    const only = { ...hurdle, weight: 50 };
    expect(unitNeeds([half, only])?.hurdles).toEqual([]);
    const guessed = { ...hurdle, guess: 80 };
    expect(unitNeeds([half, guessed, rest])?.hurdles).toEqual([]);
    const both = [half, guessed, { ...rest, guess: 80 }];
    expect(unitNeeds(both)?.hurdles).toEqual([guessed]);
    expect(needs([half, only])['P']).toBe(50);
  });

  it('answers for all that is left when weight is not listed yet', () => {
    const result = unitNeeds([half]);
    expect(result?.task).toBeNull();
    expect(needs([half])['D']).toBe(69);
  });

  it('names an open hurdle worth nothing next to the answer', () => {
    const hurdle = task({ id: 2, weight: 0, hurdle: 50 });
    const final = task({ id: 3, weight: 50 });
    const result = unitNeeds([half, hurdle, final]);
    expect(result?.hurdles).toEqual([hurdle]);
    expect(result?.task).toBe(final);
    expect(needs([half, hurdle, final])['D']).toBe(69);
  });

  it('forgets the hurdle of a set once it is safe', () => {
    const quizzes = task({
      id: 2,
      weight: 20,
      marks: [100, null, null],
      hurdle: 50,
    });
    const final = task({ id: 3, weight: 30 });
    expect(unitNeeds([half, quizzes, final])?.hurdles).toEqual([quizzes]);
    const safe = { ...quizzes, marks: [100, 50, null] };
    expect(unitNeeds([half, safe, final])?.hurdles).toEqual([]);
  });

  it('asks nothing of an assessment worth nothing', () => {
    const final = task({ id: 2, weight: 50 });
    const practice = task({ id: 3, weight: 0 });
    expect(unitNeeds([half, final, practice])?.task).toBe(final);
    expect(unitNeeds([half, final, practice])?.hurdles).toEqual([]);
  });

  it('shows what was reached once all marks are in', () => {
    expect(needs([task({ mark: 60 })])).toEqual({
      P: 'certain',
      C: 'certain',
      D: 'impossible',
      HD: 'impossible',
    });
  });

  it('has nothing to say about too much weight', () => {
    expect(unitNeeds([task(), task({ id: 2, weight: 1 })])).toBeNull();
  });
});

describe('wamNeed', () => {
  it('covers open units and later ones', () => {
    const units = [unit({ mark: 70 }), unit()];
    expect(wamNeed(record({ units, targetWam: 75, laterUnits: 1 }))).toEqual(
      jasmine.objectContaining({ status: 'needed', over: 2 })
    );
  });

  it('takes a later unit as 6 credit points above level 1', () => {
    const need = wamNeed(
      record({ units: [unit({ mark: 70 })], targetWam: 75, laterUnits: 1 })
    );
    expect(need?.status === 'needed' && need.average.ceil(1)).toBe(80);
  });

  it('ignores what-ifs, so the answer stays put', () => {
    const at = (guess: number | null) => {
      const need = wamNeed(
        record({ units: [unit({ mark: 70 }), unit({ guess })], targetWam: 75 })
      );
      return need?.status === 'needed' && need.average.ceil(1);
    };
    expect(at(null)).toBe(80);
    expect(at(30)).toBe(80);
  });

  it('counts the marks already in an open unit', () => {
    const started = unit({
      tasks: [task({ weight: 60, mark: 0 }), task({ id: 2, weight: 40 })],
    });
    const units = [unit({ mark: 70 }), started];
    expect(wamNeed(record({ units, targetWam: 70 }))).toEqual(
      jasmine.objectContaining({ status: 'impossible', best: 55 })
    );
  });

  it('is certain only from marks already earned', () => {
    const banked = unit({
      tasks: [task({ weight: 80, mark: 100 }), task({ id: 2, weight: 20 })],
    });
    const status = (units: RecordUnit[], targetWam: number, laterUnits = 0) =>
      wamNeed(record({ units, targetWam, laterUnits }))?.status;
    expect(status([unit({ mark: 70 }), banked], 75)).toBe('certain');
    expect(status([unit({ mark: 70 }), banked], 75.001)).toBe('needed');
    expect(status([unit({ mark: 70 })], 35, 1)).toBe('certain');
    expect(status([unit({ mark: 70 })], 36, 1)).toBe('needed');
  });

  it('says when the units count differently', () => {
    const mixed = (level: number, creditPoints: number) =>
      wamNeed(record({ units: [unit(), unit({ level, creditPoints })] }))
        ?.mixed;
    expect(mixed(2, 6)).toBeFalse();
    expect(mixed(1, 6)).toBeTrue();
    expect(mixed(1, 12)).toBeFalse();
  });

  it('is null with nothing to come', () => {
    expect(wamNeed(record({ units: [unit({ creditPoints: 0 })] }))).toBeNull();
    expect(wamNeed(record({ units: [unit({ mark: 70 })] }))).toBeNull();
  });
});

describe('parseRecord', () => {
  const full = record({
    units: [
      unit({
        tasks: [task({ marks: [7.5, null, 0], outOf: 10, weight: 12.5 })],
      }),
      unit({ id: uuid(2), outcome: 'NH', guess: 60 }),
    ],
    targetWam: 72.5,
    laterUnits: 4,
    malaysia: true,
  });

  it('reads back what was exported', () => {
    expect(parseRecord(JSON.stringify(full))).toEqual(full);
  });

  it('refuses anything else', () => {
    const [first] = full.units;
    const broken: unknown[] = [
      null,
      [],
      {},
      { ...full, version: 2 },
      { ...full, units: {} },
      { ...full, units: [null] },
      { ...full, targetWam: '70' },
      { ...full, units: [{ ...first, mark: 101 }] },
      { ...full, units: [{ ...first, mark: undefined }] },
      { ...full, units: [{ ...first, outcome: 'XX' }] },
      { ...full, units: [{ ...first, name: 5 }] },
      { ...full, units: [{ ...first, tasks: [task({ outOf: 0 })] }] },
      {
        ...full,
        units: [{ ...first, tasks: [task({ mark: 11, outOf: 10 })] }],
      },
      ...[
        undefined,
        null,
        5,
        {},
        [],
        Array(51).fill(1),
        [1, '2'],
        [1, 101],
      ].map((marks) => ({
        ...full,
        units: [{ ...first, tasks: [{ ...task(), marks }] }],
      })),
      { ...full, units: [{ ...first, tasks: [task({ weight: -1 })] }] },
      { ...full, units: [{ ...first, tasks: [task({ weight: 101 })] }] },
      { ...full, units: [{ ...first, tasks: [task({ mark: -1 })] }] },
      { ...full, units: [{ ...first, tasks: [task({ outOf: 1e9 })] }] },
      { ...full, units: [{ ...first, tasks: [task({ hurdle: 101 })] }] },
      { ...full, units: [{ ...first, tasks: [task({ guess: 101 })] }] },
      { ...full, units: [{ ...first, mark: -1 }] },
      { ...full, units: [{ ...first, guess: 101 }] },
      { ...full, units: [{ ...first, level: 10 }] },
      { ...full, units: [{ ...first, creditPoints: 97 }] },
      { ...full, units: Array(101).fill(first) },
      { ...full, units: [{ ...first, tasks: Array(51).fill(task()) }] },
      { ...full, targetWam: 101 },
      { ...full, laterUnits: 49 },
    ];
    for (const value of broken) {
      expect(() => parseRecord(JSON.stringify(value)))
        .withContext(JSON.stringify(value))
        .toThrow();
    }
    expect(() => parseRecord('not json')).toThrow();
  });

  it('keeps the mark of a hurdle worth nothing', () => {
    const tasks = [task({ weight: 0, hurdle: 50, mark: 60 })];
    const saved = { ...full, units: [unit({ tasks })] };
    expect(parseRecord(JSON.stringify(saved))).toEqual(saved);
  });

  it('keeps names short and unit marks whole', () => {
    const [read] = parseRecord(
      JSON.stringify({
        ...full,
        units: [unit({ name: 'x'.repeat(500), mark: 69.5, guess: 70.4 })],
      })
    ).units;
    expect(read.name.length).toBe(200);
    expect(read.mark).toBe(70);
    expect(read.guess).toBe(70);
  });

  it('keeps the ids it can use, so that a reload mixes nothing up', () => {
    const [first, second] = full.units;
    const units = [
      { ...first, id: uuid(7) },
      { ...second, id: uuid(3) },
    ];
    expect(parseRecord(JSON.stringify({ ...full, units })).units).toEqual(
      units
    );
  });

  it('drops fields it does not know and hands out fresh ids', () => {
    for (const id of [undefined, 9, uuid(9)]) {
      const units = full.units.map((u) => ({ ...u, id, extra: 1 }));
      const read = parseRecord(JSON.stringify({ ...full, extra: 1, units }));
      const named = read.units.map((u, i) => ({ ...u, id: uuid(i + 1) }));
      expect({ ...read, units: named }).toEqual(full);
      expect(parseRecord(JSON.stringify(read))).toEqual(read);
    }
  });
});

describe('aimAt', () => {
  const half = task({ weight: 50, mark: 80 });
  const open = task({ id: 2, weight: 30 });
  const other = task({ id: 3, weight: 20, marks: [100, null, null, null] });

  it('ends on every mark in the range the unit can still reach', () => {
    const { low, high } = markRange([half, open, other]);
    expect([low, high]).toEqual([45, 90]);
    for (let mark = low; mark <= high; mark++) {
      const aimed = aimAt(unit({ tasks: [half, open, other] }), mark);
      expect(whatIfResult(aimed)?.mark).withContext(`${mark}`).toBe(mark);
      expect(aimedMark(aimed)).withContext(`${mark}`).toBe(mark);
      expect(aimed.tasks[0]).toEqual(half);
      expect(aimed.tasks[1].guess).toBe(aimed.tasks[2].guess);
    }
  });

  it('is kept on the unit while its tasks can not say', () => {
    expect(aimAt(unit(), 77).guess).toBe(77);
    const short = aimAt(unit({ tasks: [half, open] }), 77);
    expect(short.guess).toBe(77);
    expect(short.tasks[1].guess).toBeNull();
    expect(aimedMark(short)).toBe(77);
  });

  it('shows where the circle is even when a hurdle lowers the result', () => {
    const exam = task({ id: 2, weight: 50, hurdle: 50 });
    const aimed = aimAt(unit({ tasks: [half, exam] }), 60);
    expect(aimed.tasks[1].guess).toBe(40);
    expect(aimedMark(aimed)).toBe(60);
    expect(whatIfResult(aimed)?.grade).toBe('NH');
  });

  it('holds a what-if from before the marks to what they allow', () => {
    const low = unit({
      guess: 90,
      tasks: [task({ weight: 50, mark: 20 }), task({ id: 2, weight: 50 })],
    });
    expect(whatIfResult(low)?.mark).toBe(60);
    expect(aimedMark(low)).toBe(60);
    const high = unit({ guess: 45, tasks: [task({ weight: 60, mark: 100 })] });
    expect(whatIfResult(high)?.mark).toBe(60);
  });

  it('is not offered where only a hurdle worth nothing is open', () => {
    const hurdle = task({ id: 2, weight: 0, hurdle: 50 });
    expect(canAim(unit({ tasks: [task({ mark: 80 }), hurdle] }))).toBeFalse();
    expect(canAim(unit({ tasks: [task(), hurdle] }))).toBeTrue();
    expect(canAim(unit())).toBeTrue();
    expect(canAim(unit({ mark: 70 }))).toBeFalse();
  });
});
