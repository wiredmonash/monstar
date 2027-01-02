import { firstSemesterOf, isNewUnit } from './new-unit.helper';
import { UnitCardData } from './unit.schema';

const YEAR = new Date().getFullYear();

describe('isNewUnit', () => {
  const isNew = (changes: Partial<UnitCardData>) =>
    isNewUnit({
      unitCode: 'law4575',
      name: 'Outer space law',
      reviews: [],
      avgOverallRating: 0,
      tags: [],
      offerings: [],
      newIn: YEAR,
      ...changes,
    });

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
