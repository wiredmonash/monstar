import { EMPTY_RECORD } from './engine/grade-record';
import { GradeRecord, RecordUnit } from './engine/grade-record.types';
import { GRADES } from './grades-save.helper';

const unit = (code: string, change: Partial<RecordUnit> = {}): RecordUnit => ({
  id: crypto.randomUUID(),
  code,
  name: '',
  level: 2,
  creditPoints: 6,
  tasks: [],
  mark: null,
  outcome: null,
  guess: null,
  ...change,
});
const record = (
  units: RecordUnit[],
  change: Partial<GradeRecord> = {}
): GradeRecord => ({ ...EMPTY_RECORD, units, ...change });
const marks = ({ units }: GradeRecord) =>
  Object.fromEntries(units.map(({ code, mark }) => [code, mark]));

describe('merging the grades of two devices', () => {
  const base = record([unit('FIT1', { mark: 60 }), unit('FIT2')]);
  const edit = (code: string, mark: number) =>
    record(base.units.map((u) => (u.code === code ? { ...u, mark } : u)));

  it('keeps what each of them changed', () => {
    const { data, clashes } = GRADES.merge(
      base,
      edit('FIT1', 65),
      edit('FIT2', 80)
    );
    expect(marks(data)).toEqual({ FIT1: 65, FIT2: 80 });
    expect(clashes).toEqual([]);
  });

  it('asks about a unit that both changed', () => {
    const [mine, theirs] = [edit('FIT1', 65), edit('FIT1', 70)];
    const { clashes } = GRADES.merge(base, mine, theirs);
    expect(clashes).toEqual(['FIT1']);
    const side = (prefer: 'mine' | 'theirs') =>
      marks(GRADES.merge(base, mine, theirs, prefer).data)['FIT1'];
    expect(side('mine')).toBe(65);
    expect(side('theirs')).toBe(70);
  });

  it('keeps the units that each device added', () => {
    const added = (code: string) => record([unit(code), ...base.units]);
    const { data, clashes } = GRADES.merge(base, added('FIT3'), added('FIT4'));
    expect(clashes).toEqual([]);
    expect(Object.keys(marks(data))).toEqual(['FIT3', 'FIT1', 'FIT2', 'FIT4']);
  });

  it('does not take other ids for another mark', () => {
    const mine = record([unit('FIT1', { mark: 60 })]);
    const theirs = record([unit('FIT1', { mark: 60 })]);
    const { data, clashes } = GRADES.merge(null, mine, theirs);
    expect(clashes).toEqual([]);
    expect(data.units).toEqual(theirs.units);
  });

  it('asks about a unit that both added, and keeps it once', () => {
    const [mine, theirs] = [60, 75].map((mark) =>
      record([unit('FIT3', { mark }), ...base.units])
    );
    for (const prefer of ['mine', 'theirs'] as const) {
      const { data, clashes } = GRADES.merge(base, mine, theirs, prefer);
      expect(clashes).toEqual(['FIT3']);
      const { mark } = { mine, theirs }[prefer].units[0];
      expect(data.units).toEqual([{ ...theirs.units[0], mark }, ...base.units]);
    }
  });

  describe('with a repeated unit', () => {
    const old = unit('FIT1045', { mark: 42 });
    const repeat = unit('FIT1045', { mark: 71 });
    const list = ({ units }: GradeRecord) => units.map(({ mark }) => mark);

    it('keeps the repeat added here and the first try corrected there', () => {
      const { data, clashes } = GRADES.merge(
        record([old]),
        record([repeat, old]),
        record([{ ...old, mark: 44 }])
      );
      expect(clashes).toEqual([]);
      expect(list(data)).toEqual([71, 44]);
    });

    it('never drops the try that nobody touched', () => {
      const open = { ...repeat, mark: null };
      for (const prefer of ['mine', 'theirs'] as const) {
        const { data } = GRADES.merge(
          record([open, old]),
          record([old]),
          record([repeat, old]),
          prefer
        );
        expect(list(data)).toContain(42);
        expect(data.units.length).toBe(2);
      }
    });

    it('pairs the equal tries of two devices, and adds the other', () => {
      const theirs = record([{ ...old, id: crypto.randomUUID() }]);
      const { data, clashes } = GRADES.merge(
        null,
        record([repeat, old]),
        theirs
      );
      expect(clashes).toEqual([]);
      expect(data.units).toEqual([repeat, ...theirs.units]);
    });
  });

  it('keeps away what either device removed, but never a mark', () => {
    const without = (...removed: string[]) => record([], { removed });
    const merged = (mine: GradeRecord, theirs: GradeRecord) =>
      GRADES.merge(without('FIT1'), mine, theirs).data;
    expect(
      merged(without('FIT1', 'FIT2'), without('FIT1', 'FIT3')).removed
    ).toEqual(['FIT1', 'FIT2', 'FIT3']);
    expect(merged(without('FIT1'), without()).removed).toEqual([]);
    const marked = record([unit('FIT2', { mark: 60 })]);
    expect(marks(merged(without('FIT2'), marked))).toEqual({ FIT2: 60 });
  });

  it('keeps the settings changed here, and takes the others', () => {
    const mine = record([unit('FIT3')], { targetWam: 60, malaysia: true });
    const theirs = record([unit('FIT4')], { targetWam: 80, laterUnits: 5 });
    const { data } = GRADES.merge(null, mine, theirs);
    expect([data.targetWam, data.laterUnits, data.malaysia])
      .withContext('on a new account')
      .toEqual([60, 5, true]);
    expect(GRADES.merge(theirs, { ...theirs, targetWam: 85 }, theirs).data)
      .withContext('changed here since')
      .toEqual({ ...theirs, targetWam: 85 });
  });
});
