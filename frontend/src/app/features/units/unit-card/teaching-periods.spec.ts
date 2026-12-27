import { IOffering } from '../unit.schema';
import { fullPeriodName, shortPeriodNames } from './teaching-periods';

const offered = (...periods: string[]) =>
  periods.map((period) => ({ period }) as IOffering);

describe('shortPeriodNames', () => {
  it('shortens each period once', () => {
    expect(
      shortPeriodNames(
        offered('First semester', 'First semester', 'Teaching period 3')
      )
    ).toEqual(['TP 3', 'Sem 1']);
  });

  it('puts the shortest first, then follows the list', () => {
    expect(
      shortPeriodNames(
        offered(
          'Full year',
          'Winter semester',
          'Trimester 2',
          'Second semester',
          'First semester'
        )
      )
    ).toEqual(['Sem 1', 'Sem 2', 'Tri 2', 'Winter', 'Full Year']);
  });

  it('keeps a period it does not know, after known ones of that length', () => {
    expect(shortPeriodNames(offered('Other', 'Second semester'))).toEqual([
      'Sem 2',
      'Other',
    ]);
  });
});

describe('fullPeriodName', () => {
  it('gives back the name the handbook uses', () => {
    expect(fullPeriodName('Oct MY')).toBe(
      'October intake teaching period, Malaysia campus'
    );
  });

  it('returns a label that is not a period as it is', () => {
    expect(fullPeriodName('No Offerings in 2027')).toBe('No Offerings in 2027');
  });
});
