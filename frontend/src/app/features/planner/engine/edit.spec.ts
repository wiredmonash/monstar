import { ELECTIVE } from './catalogue';
import {
  addUnit,
  applyAutoPlan,
  dropUnit,
  emptyPlan,
  findItem,
  goalOf,
  itemsOf,
  moveItem,
  openPeriods,
  removeItem,
  setSpan,
  slotsOf,
  swapUnit,
  toggleLock,
} from './edit';
import { slotByKey } from './periods';
import { SavedPlan } from './share.types';
import { catalogueOf, place, rawUnit } from './testing';

const plan: SavedPlan = {
  ...emptyPlan(2027),
  waiting: ['AAA1001', ELECTIVE],
  done: ['AAA1002'],
  placements: place({
    '2027S1': `AAA1003 ${ELECTIVE}`,
    '2028S2': `AAA1004 ${ELECTIVE}`,
  }),
};

const semester1 = slotByKey('2027S1')!;

const codesAt = (saved: SavedPlan, where: string) =>
  itemsOf(saved)
    .filter((item) => item.place === where)
    .map(({ code }) => code);

describe('plan edits', () => {
  it('move a unit without losing or doubling one', () => {
    let moved = plan;
    for (const to of ['2027S2', 'done', 'waiting', '2029S1'])
      moved = moveItem(moved, findItem(moved, 'AAA1003')!, to);
    expect(codesAt(moved, '2029S1')).toEqual(['AAA1003']);
    expect(itemsOf(moved).length).toBe(itemsOf(plan).length);
    expect(addUnit(moved, 'AAA1003')).toBe(moved);
  });

  it('tell electives apart', () => {
    const second = itemsOf(plan).filter(({ code }) => code === ELECTIVE)[2];
    const removed = removeItem(plan, second);
    expect(codesAt(removed, '2028S2')).toEqual(['AAA1004']);
    expect(codesAt(removed, '2027S1')).toEqual(['AAA1003', ELECTIVE]);
  });

  it('keep every unit when the plan gets shorter or moves', () => {
    const shorter = setSpan(plan, { years: 1 });
    expect(codesAt(shorter, 'waiting')).toEqual([
      'AAA1001',
      ELECTIVE,
      'AAA1004',
      ELECTIVE,
    ]);
    const later = setSpan(plan, { startYear: 2028 });
    expect(codesAt(later, '2029S2')).toEqual(['AAA1004', ELECTIVE]);
    const midYear = setSpan(plan, { midYear: true });
    expect(codesAt(midYear, 'waiting')).toContain('AAA1003');
    expect(slotsOf(midYear)[0].key).toBe('2027S2');
    // Summer B is over by then
    const early = { ...midYear, extraSlots: ['2027SSB', '2028SSB'] };
    expect(slotsOf(early)[0].key).toBe('2027S2');
    expect(slotsOf(early).map(({ key }) => key)).toContain('2028SSB');
    // So it opens in the next year, where it can be closed again
    expect(openPeriods(midYear, ['S1', 'SSB', 'SSA']).extraSlots).toEqual([
      '2028SSB',
      '2027SSA',
    ]);
  });

  it('leave other units alone when an item has moved on', () => {
    const [first] = itemsOf(plan).filter(({ place }) => place === '2027S1');
    const without = removeItem(plan, first);
    expect(removeItem(without, first)).toBe(without);
    expect(moveItem(without, first, '2028S1')).toBe(without);
  });

  it('drop every elective but those passed', () => {
    const more = addUnit(addUnit(plan, ELECTIVE, 'done'), ELECTIVE);
    const places = itemsOf(dropUnit(more, ELECTIVE))
      .filter(({ code }) => code === ELECTIVE)
      .map(({ place }) => place);
    expect(new Set(places)).toEqual(new Set(['done']));
  });

  it('keep a period that a mid-year student can take', () => {
    const late = addUnit(emptyPlan(2027), 'AAA1001', '2027T3');
    expect(codesAt(setSpan(late, { midYear: true }), '2027T3')).toEqual([
      'AAA1001',
    ]);
  });

  it('hand the auto-planner what it may move, and take its answer', () => {
    const catalogue = catalogueOf(
      ...['AAA1001', 'AAA1002', 'AAA1003'].map((code) => rawUnit(code))
    );
    const locked = toggleLock(plan, findItem(plan, 'AAA1003')!);
    const goal = goalOf(locked, catalogue);
    expect(goal.wanted).toEqual(['AAA1001', ELECTIVE, ELECTIVE, ELECTIVE]);
    expect(goal.locked.map(({ code }) => code)).toEqual(['AAA1003']);

    const applied = applyAutoPlan(
      locked,
      {
        status: 'found',
        proven: true,
        placements: place({ '2027S1': 'AAA1003 AAA1001' }),
      },
      catalogue
    );
    expect(applied.placements.map(({ code }) => code)).toEqual([
      // Not in the catalogue, so it stays where it was
      'AAA1004',
      'AAA1003',
      'AAA1001',
    ]);
    expect(applied.placements.map((item) => !!item.locked)).toEqual([
      false,
      true,
      false,
    ]);
    expect(applied.waiting).toEqual([]);
  });

  it('remember which units the auto-planner added', () => {
    const catalogue = catalogueOf(
      ...['AAA1001', 'AAA1002', 'AAA2001'].map((code) => rawUnit(code))
    );
    const added = (saved: SavedPlan) =>
      saved.placements.filter((item) => item.added).map(({ code }) => code);
    const wanted = addUnit(addUnit(emptyPlan(2027), 'AAA2001'), ELECTIVE);
    const applied = applyAutoPlan(
      wanted,
      {
        status: 'found',
        proven: true,
        placements: place({
          '2027S1': `AAA1001 ${ELECTIVE} ${ELECTIVE}`,
          '2027S2': 'AAA2001',
        }),
      },
      catalogue
    );
    expect(added(applied)).toEqual(['AAA1001', ELECTIVE]);
    // So it may pick others next time
    expect(goalOf(applied, catalogue).wanted).toEqual([ELECTIVE, 'AAA2001']);

    const item = findItem(applied, 'AAA1001')!;
    expect(added(toggleLock(applied, item))).toContain('AAA1001');
    expect(added(moveItem(applied, item, '2027S2'))).toContain('AAA1001');
    expect(added(swapUnit(applied, item, 'AAA1002', semester1))).toEqual([
      ELECTIVE,
    ]);
    // Taken off the board and put back, it is the student's own
    const waiting = moveItem(applied, item, 'waiting');
    const back = moveItem(waiting, findItem(waiting, 'AAA1001')!, '2027S1');
    expect(added(back)).toEqual([ELECTIVE]);
  });
});
