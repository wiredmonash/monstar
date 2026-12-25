import { ELECTIVE } from './catalogue';
import { emptyPlan, findItem, swapUnit } from './edit';
import { slotByKey } from './periods';
import { checkPlan } from './rules';
import { SavedPlan } from './share';
import {
  breaks,
  codesIn,
  fitOf,
  progressOf,
  reasonFor,
  searchUnits,
  slotForSwap,
  swapsFor,
  unitsFitting,
  unitsIn,
} from './suggest';
import { catalogueOf, place, rawUnit } from './testing';

const only = (...periods: string[]) => ({
  offerings: Object.fromEntries(periods.map((name) => [name, ['Clayton']])),
});

const catalogue = catalogueOf(
  rawUnit('MTH2010', { rating: 3, reviews: 40 }),
  rawUnit('MTH2021', { rating: 4.8, reviews: 40 }),
  rawUnit('MTH2141', only('Second semester')),
  rawUnit('MTH3000', { prerequisites: [{ need: 1, units: ['MTH2010'] }] }),
  rawUnit('FIT1045', { name: 'Introduction to programming' }),
  rawUnit('FIT1047', { rating: 5, reviews: 1 }),
  rawUnit('FIT1049', { rating: 4.5, reviews: 80 }),
  rawUnit('FIT1050', { permission: true, rating: 5, reviews: 90 }),
  rawUnit('FIT2014', {
    prerequisites: [
      { need: 1, units: ['MTH2010', 'MTH2021', 'MTH2141', 'MAT1830'] },
      { need: 1, units: ['FIT1045'] },
    ],
  }),
  rawUnit('FIT3000', { cpRequired: 12, prohibitions: ['FIT1008'] }),
  rawUnit('FIT1999', { discontinued: true, name: 'Old programming' })
);

const plan = (
  bySlot: Record<string, string>,
  more: Partial<SavedPlan> = {}
): SavedPlan => ({ ...emptyPlan(2027), placements: place(bySlot), ...more });

const codes = (units: { code: string }[]) => units.map(({ code }) => code);

describe('plan suggestions', () => {
  it('find units however the code is typed, old ones last', () => {
    const search = (text: string) => codes(searchUnits(text, catalogue, 30));
    expect(search('FIT 2014')).toEqual(['FIT2014']);
    expect(search('fit2014')).toEqual(['FIT2014']);
    expect(search('programming')).toEqual(['FIT1045', 'FIT1999']);
    // Only a rule of another unit still names these two
    expect(search('FIT100')).toEqual(['FIT1008']);
    expect(search('MAT1830')).toEqual(['MAT1830']);
    // Nothing names this one, but it may have been passed long ago
    expect(search('ABC 1234')).toEqual(['ABC1234']);
    expect(search('ABC123')).toEqual([]);
  });

  it('read every code in a pasted text once', () => {
    expect(codesIn('FIT1045, fit 1047\nXFIT1049 FIT1045 (MAT1830)')).toEqual([
      'FIT1045',
      'FIT1047',
      'MAT1830',
    ]);
  });

  it('leave out what is no unit in a pasted text', () => {
    const paste = (text: string) => unitsIn(text, catalogue);
    expect(paste('From Feb 2027: FIT1045, FIT1008 (fit 2028)')).toEqual([
      'FIT1045',
      'FIT1008',
    ]);
    // An old unit that nothing mentions, on its own or in a list
    expect(paste('FIT 1234')).toEqual(['FIT1234']);
    expect(paste('fit1045, fit 1234')).toEqual(['FIT1045', 'FIT1234']);
  });

  it('say which unit another one is there for', () => {
    const saved = plan({
      '2027S1': `MTH2010 FIT1045 FIT1047 ${ELECTIVE}`,
      '2027S2': 'FIT2014 FIT3000',
    });
    const reason = (index: number) => reasonFor(saved, index, catalogue);
    expect(reason(0)?.code).toBe('FIT2014');
    expect(reason(1)?.code).toBe('FIT2014');
    expect(reason(2)).toBeUndefined();
    expect(reason(3)).toEqual({ code: 'FIT3000', credit: 12 });
    // MTH3000 has no other way in, FIT2014 has
    const both = plan({
      '2027S1': 'MTH2010 MTH2021',
      '2027S2': 'FIT2014 MTH3000',
    });
    expect(reasonFor(both, 0, catalogue)?.code).toBe('MTH3000');
  });

  it('list the units that could stand in, and where they can go', () => {
    const saved = plan(
      { '2027S1': 'MTH2010 FIT1045', '2028S1': 'FIT2014' },
      { campuses: ['Clayton'] }
    );
    const { reason, swaps } = swapsFor(saved, 0, catalogue)!;
    expect(reason.code).toBe('FIT2014');
    expect(swaps.map(({ unit, slot }) => [unit.code, slot?.key])).toEqual([
      ['MTH2021', '2027S1'],
      // Runs in semester 2 only
      ['MTH2141', undefined],
    ]);
    const slot = slotForSwap(saved, 0, 'MTH2141', catalogue)!;
    expect(slot.key).toBe('2027S2');
    const swapped = swapUnit(
      saved,
      findItem(saved, 'MTH2010')!,
      'MTH2141',
      slot
    );
    expect(checkPlan(swapped, catalogue).errors).toBe(0);
    expect(findItem(swapped, 'MTH2010')).toBeUndefined();

    const tight = plan({ '2027S1': 'MTH2010 FIT1045', '2027S2': 'FIT2014' });
    expect(slotForSwap(tight, 0, 'MTH2141', catalogue)).toBeUndefined();
  });

  it('swap a unit only for one that all the others can live with', () => {
    // MTH3000 needs MTH2010 itself, whatever FIT2014 would take
    const saved = plan({
      '2027S1': 'MTH2010 FIT1045',
      '2028S1': 'FIT2014 MTH3000',
    });
    expect(swapsFor(saved, 0, catalogue)?.swaps).toEqual([]);
    // Already met by another one, so it does not hold the swap back
    const both = plan({ '2027S1': 'MTH2010 MTH2021', '2028S1': 'FIT2014' });
    expect(swapsFor(both, 0, catalogue)!.swaps.length).toBe(1);
  });

  it('say that a semester over the limit does not fit', () => {
    const full = plan({ '2027S1': 'FIT1045 FIT1047 FIT1049' }, { limit: 12 });
    const fit = fitOf(full, 'MTH2010', slotByKey('2027S1')!, catalogue);
    expect(breaks(fit)).toBeTrue();
  });

  it('keep a place for a unit the handbook does not have', () => {
    const saved = plan({ '2027S1': 'FIT1045 FIT9999', '2027S2': 'FIT1047' });
    expect(progressOf(saved, catalogue).gaps).toBe(5);
  });

  it('offer only units that fit, own areas and good ratings first', () => {
    const saved = plan({ '2027S1': 'FIT1045' });
    const fitting = (key: string, from = saved) =>
      unitsFitting(from, slotByKey(key)!, catalogue).map(
        ({ unit }) => unit.code
      );
    expect(fitting('2027S1')).toEqual([
      'FIT1049',
      'FIT1047',
      // Needs permission, so it comes after those with nothing to check
      'FIT1050',
      'MTH2021',
      'MTH2010',
    ]);
    expect(fitting('2027S2')).toContain('MTH2141');
    expect(
      fitting('2028S1', plan({ '2027S1': 'FIT1045', '2027S2': 'MTH2010' }))
    ).toContain('FIT2014');
    expect(fitting('2027S1', { ...saved, waiting: ['MTH2010'] })[0]).toBe(
      'MTH2010'
    );
    // No room left
    expect(fitting('2027S1', { ...saved, limit: 6 })).toEqual([]);
  });

  it('count what is left of the degree', () => {
    const saved = plan(
      { '2027S1': 'FIT1045 MTH2010', '2027S2': 'FIT2014 FIT1047 FIT1049' },
      { done: ['MAT1830', 'FIT1050'], total: 60 }
    );
    const { passed, planned, credits, gaps, missing, finish } = progressOf(
      saved,
      catalogue
    );
    expect({ passed, planned, credits, gaps, missing }).toEqual({
      passed: 2,
      planned: 5,
      // The old unit counts as 6
      credits: 42,
      gaps: 3,
      missing: 0,
    });
    expect(finish?.key).toBe('2027S2');
    expect(progressOf({ ...saved, total: 48 }, catalogue).gaps).toBe(1);
    expect(progressOf({ ...saved, total: 144 }, catalogue).missing).toBe(14);
    expect(progressOf(emptyPlan(2027), catalogue).missing).toBe(24);
  });
});
