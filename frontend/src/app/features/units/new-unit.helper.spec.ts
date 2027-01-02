import { firstSemesterOf, isNewUnit, isTakeTwo } from './new-unit.helper';
import { UnitCardData } from './unit.schema';

const YEAR = new Date().getFullYear();

const unit = (changes: Partial<UnitCardData>): UnitCardData => ({
  unitCode: 'law4575',
  name: 'Outer space law',
  reviews: [],
  avgOverallRating: 0,
  tags: [],
  offerings: [],
  ...changes,
});

describe('isNewUnit', () => {
  const isNew = (changes: Partial<UnitCardData>) =>
    isNewUnit(unit({ newIn: YEAR, ...changes }));

  it('holds for its first year, or until someone reviews it', () => {
    expect(isNew({})).toBeTrue();
    expect(isNew({ newIn: YEAR + 1 })).toBeTrue();

    expect(isNew({ newIn: YEAR - 1 })).toBeFalse();
    expect(isNew({ newIn: null })).toBeFalse();
    expect(isNew({ newIn: undefined })).toBeFalse();
    expect(isNew({ reviews: ['id'] })).toBeFalse();
    expect(isNew({ betterHandbookRatings: [4] })).toBeFalse();
  });
});

describe('isTakeTwo', () => {
  const isSecond = (year: number, changes: Partial<UnitCardData> = {}) =>
    isTakeTwo(unit({ tookOver: { year, from: ['fit2004'] }, ...changes }));

  it('holds for its first year, or until someone reviews it', () => {
    expect(isSecond(YEAR)).toBeTrue();
    expect(isSecond(YEAR + 1)).toBeTrue();

    expect(isSecond(YEAR - 1)).toBeFalse();
    expect(isSecond(YEAR, { reviews: ['id'] })).toBeFalse();
    expect(isTakeTwo(unit({ tookOver: null }))).toBeFalse();
    expect(isTakeTwo(unit({ newIn: YEAR }))).toBeFalse();
  });
});

describe('firstSemesterOf', () => {
  const first = (...periods: string[]) =>
    firstSemesterOf(periods.map((period) => ({ period })));

  it('knows the semesters under all their names', () => {
    expect(first('Second semester', 'First semester')).toBe(1);
    expect(first('First semester (extended)')).toBe(1);
    expect(first('Winter semester', 'Second semester to First semester')).toBe(
      2
    );
  });

  it('leaves out the semesters of the north, and every other time', () => {
    expect(first('First semester (Northern)', 'Term 1')).toBeUndefined();
    expect(firstSemesterOf(null)).toBeUndefined();
  });
});
