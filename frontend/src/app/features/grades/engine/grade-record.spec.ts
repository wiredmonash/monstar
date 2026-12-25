import { markRange } from './grade-math';
import {
  aimAt,
  aimedMark,
  canAim,
  EMPTY_RECORD,
  finalResult,
  GradeRecord,
  parseRecord,
  RecordTask,
  RecordUnit,
  splitUnits,
  UNCOUNTED,
  unitNeeds,
  wamNeed,
  whatIfResult,
} from './grade-record';

const task = (change: Partial<RecordTask> = {}): RecordTask => ({
  id: 1,
  name: 'Task',
  weight: 100,
  mark: null,
  outOf: 100,
  hurdle: null,
  guess: null,
  ...change,
});

const unit = (change: Partial<RecordUnit> = {}): RecordUnit => ({
  id: 1,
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

/** The needs as text: a per cent, 'certain' or 'impossible'. */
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
    // A what-if is a per cent, whatever the task is out of
    tasks[1].outOf = 20;
    expect(whatIfResult(unit({ tasks, guess: 65 }))?.mark).toBe(70);
  });

  it('takes an open pass or fail hurdle as met in a what-if only', () => {
    const tasks = [
      task({ mark: 80 }),
      task({ id: 2, weight: 0, outOf: 1, hurdle: 100 }),
    ];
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
    // 35 banked: 14.5, 24.5, 34.5 and 44.5 more from 50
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
    expect(needs([half, quiz, final])['D']).toBe(48.4);
  });

  it('answers for the heaviest task once every slider has moved', () => {
    const quiz = task({ id: 2, weight: 20, guess: 100 });
    const final = task({ id: 3, weight: 30, guess: 10 });
    expect(unitNeeds([half, quiz, final])?.task).toBe(final);
  });

  it('does not name a task while weight is missing', () => {
    const open = task({ id: 2, weight: 20 });
    expect(unitNeeds([half, open])?.task).toBeNull();
    expect(unitNeeds([half, { ...open, guess: 50 }])?.task).toBeNull();
    // 35 and 10 banked, 24.5 more from the 30 that is missing
    expect(needs([half, { ...open, guess: 50 }])['D']).toBe(81.7);
  });

  it('lists a weighted hurdle beside an average that would miss it', () => {
    const hurdle = task({ id: 2, weight: 20, hurdle: 50 });
    const rest = task({ id: 3, weight: 30 });
    expect(unitNeeds([half, hurdle, rest])?.hurdles).toEqual([hurdle]);
    // Its own minimum is part of the answer when it is the only task
    const only = { ...hurdle, weight: 50 };
    expect(unitNeeds([half, only])?.hurdles).toEqual([]);
    // A what-if counts as its mark
    const guessed = { ...hurdle, guess: 80 };
    expect(unitNeeds([half, guessed, rest])?.hurdles).toEqual([]);
    expect(needs([half, only])['P']).toBe(50);
  });

  it('answers for all that is left when weight is not listed yet', () => {
    const result = unitNeeds([half]);
    expect(result?.task).toBeNull();
    expect(needs([half])['D']).toBe(69);
  });

  it('names open pass or fail hurdles next to the answer', () => {
    const hurdle = task({ id: 2, weight: 0, outOf: 1, hurdle: 100 });
    const final = task({ id: 3, weight: 50 });
    const result = unitNeeds([half, hurdle, final]);
    expect(result?.hurdles).toEqual([hurdle]);
    expect(result?.task).toBe(final);
    expect(needs([half, hurdle, final])['D']).toBe(69);
  });

  it('has nothing to say with no tasks, all marked, or too much weight', () => {
    expect(unitNeeds([])).toBeNull();
    expect(unitNeeds([task({ mark: 60 })])).toBeNull();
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
    // A later unit can still score 0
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
      unit({ id: 1, tasks: [task({ mark: 7.5, outOf: 10, weight: 12.5 })] }),
      unit({ id: 2, outcome: 'NH', guess: 60 }),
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
      { ...full, units: [{ ...first, outcome: 'XX' }] },
      { ...full, units: [{ ...first, name: 5 }] },
      { ...full, units: [{ ...first, tasks: [task({ outOf: 0 })] }] },
      {
        ...full,
        units: [{ ...first, tasks: [task({ mark: 11, outOf: 10 })] }],
      },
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

  const damage = (change: object, taskChange: object = {}) =>
    JSON.stringify({
      ...full,
      units: [
        { ...unit({ mark: 70 }), id: 1 },
        {
          ...unit({ tasks: [task({ mark: 90 })] }),
          ...change,
          tasks: [{ ...task({ mark: 90 }), ...taskChange }],
        },
      ],
    });
  // JSON.stringify drops an undefined value, so the field goes missing
  const senseless = [undefined, null, 'six', '6', {}, -1, 1e9];
  const second = (json: string) => parseRecord(json, true).units[1];

  it('counts nothing for a unit whose size is lost', () => {
    for (const field of ['level', 'creditPoints'] as const) {
      for (const value of senseless) {
        const read = parseRecord(damage({ [field]: value }), true);
        expect(read.units[1][field]).withContext(String(value)).toBeNull();
        const { done, open, guessed } = splitUnits(read.units);
        expect(done.map((u) => u.result.mark)).toEqual([70]);
        expect([...open, ...guessed]).toEqual([]);
        // It can be exported and imported again as it is
        expect(parseRecord(JSON.stringify(read))).toEqual(read);
      }
    }
  });

  it('leaves a task open when one of its numbers is lost', () => {
    for (const field of ['weight', 'outOf', 'mark', 'hurdle'] as const) {
      for (const value of senseless) {
        if (field === 'hurdle' && value === null) continue;
        const read = parseRecord(damage({}, { [field]: value }), true);
        expect(read.units[1].tasks[0].mark)
          .withContext(`${field} ${value}`)
          .toBeNull();
        expect(finalResult(read.units[1])).toBeNull();
        expect(() => wamNeed(read)).not.toThrow();
      }
    }
  });

  it('keeps everything else of a damaged record', () => {
    const json = damage({ mark: 'x', guess: 'x' }, { guess: 'x' });
    expect(() => parseRecord(json)).toThrow();
    const read = parseRecord(json, true);
    expect(read.units[0].mark).toBe(70);
    expect(read.units[1].mark).toBeNull();
    expect(read.units[1].guess).toBeNull();
    expect(read.units[1].tasks[0]).toEqual(task({ mark: 90 }));
    expect(second(damage({}, { outOf: 60, hurdle: 'x' })).tasks[0]).toEqual(
      task({ outOf: 60 })
    );
    expect(second(damage({}, { mark: 150 })).tasks[0].mark).toBeNull();

    const settings = JSON.stringify({
      ...full,
      targetWam: 'x',
      laterUnits: {},
    });
    expect(parseRecord(settings, true)).toEqual({
      ...full,
      targetWam: 70,
      laterUnits: 0,
    });
  });

  it('reads as much as fits of a record that is too long', () => {
    const units = Array.from({ length: 101 }, () => unit({ mark: 70 }));
    const long = JSON.stringify({ ...full, units });
    expect(parseRecord(long, true).units.length).toBe(100);
  });

  it('does not count the tasks in place of a lost result', () => {
    for (const change of [{ mark: '71' }, { outcome: 'XX' }, { outcome: 0 }]) {
      const { units } = parseRecord(damage(change), true);
      expect(units[1].creditPoints).toBeNull();
      expect(splitUnits(units).done.length).toBe(1);
    }
    expect(second(damage({})).creditPoints).toBe(6);
  });

  it('reads past lost text and a lost task list', () => {
    const named = second(damage({ name: null }, { name: undefined }));
    expect([named.name, named.tasks[0].name]).toEqual(['', '']);
    expect(named.tasks[0].mark).toBe(90);

    const units = [unit({ mark: 70 }), { ...unit(), tasks: 'x' }];
    const read = parseRecord(JSON.stringify({ ...full, units }), true);
    expect(read.units[0].mark).toBe(70);
    expect(read.units[1].tasks).toEqual([]);
  });

  it('turns a scored hurdle with no weight into met or missed', () => {
    const read = (mark: number | null) =>
      parseRecord(
        JSON.stringify({
          ...full,
          units: [
            unit({ tasks: [task({ weight: 0, hurdle: 50, mark, guess: 70 })] }),
          ],
        })
      ).units[0].tasks[0];
    expect(read(60)).toEqual(
      task({ weight: 0, hurdle: 100, outOf: 1, mark: 1 })
    );
    expect(read(40).mark).toBe(0);
    expect(read(null).mark).toBeNull();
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
      { ...first, id: 7 },
      { ...second, id: 3 },
    ];
    expect(parseRecord(JSON.stringify({ ...full, units })).units).toEqual(
      units
    );
  });

  it('drops fields it does not know and hands out fresh ids', () => {
    const odd = {
      ...full,
      extra: 1,
      units: full.units.map((u) => ({ ...u, id: 9, extra: 1 })),
    };
    expect(parseRecord(JSON.stringify(odd))).toEqual(full);
  });
});

describe('aimAt', () => {
  const half = task({ weight: 50, mark: 80 });
  const open = task({ id: 2, weight: 30 });
  const other = task({ id: 3, weight: 20 });

  it('ends on every mark in the range the unit can still reach', () => {
    const { low, high } = markRange([half, open, other]);
    expect([low, high]).toEqual([40, 90]);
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

  it('is not offered where only a pass or fail hurdle is open', () => {
    const met = task({ id: 2, weight: 0, outOf: 1, hurdle: 100 });
    expect(canAim(unit({ tasks: [task({ mark: 80 }), met] }))).toBeFalse();
    expect(canAim(unit({ tasks: [task(), met] }))).toBeTrue();
    expect(canAim(unit())).toBeTrue();
    expect(canAim(unit({ mark: 70 }))).toBeFalse();
  });
});
