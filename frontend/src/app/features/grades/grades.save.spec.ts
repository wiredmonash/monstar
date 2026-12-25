import { EMPTY_RECORD, GradeRecord, RecordUnit } from './engine/grade-record';
import { GRADES } from './grades.save';

const unit = (code: string, change: Partial<RecordUnit> = {}): RecordUnit => ({
  id: 1,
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
  const base = record([
    unit('FIT1', { id: 1, mark: 60 }),
    unit('FIT2', { id: 2 }),
  ]);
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

  it('gives units that each device added their own ids', () => {
    const added = (code: string) =>
      record([unit(code, { id: 3 }), ...base.units]);
    const { data, clashes } = GRADES.merge(base, added('FIT3'), added('FIT4'));
    expect(clashes).toEqual([]);
    expect(data.units.length).toBe(4);
    expect(new Set(data.units.map(({ id }) => id)).size).toBe(4);
  });

  it('does not take other ids for another mark', () => {
    const mine = record([unit('FIT1', { id: 8, mark: 60 })]);
    const theirs = record([unit('FIT1', { id: 1, mark: 60 })]);
    const { data, clashes } = GRADES.merge(null, mine, theirs);
    expect(clashes).toEqual([]);
    expect(data.units.length).toBe(1);
  });

  it('keeps the settings of an account that a browser moves into', () => {
    const mine = record([unit('FIT3')], { targetWam: 60, malaysia: true });
    const theirs = record([unit('FIT4')], { targetWam: 80, laterUnits: 5 });
    const { data } = GRADES.merge(null, mine, theirs);
    expect([data.targetWam, data.laterUnits, data.malaysia]).toEqual([
      80,
      5,
      false,
    ]);
    expect(GRADES.merge(theirs, { ...theirs, targetWam: 85 }, theirs).data)
      .withContext('changed here since')
      .toEqual({ ...theirs, targetWam: 85 });
  });
});
