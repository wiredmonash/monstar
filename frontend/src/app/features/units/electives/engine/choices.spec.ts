import { readChoices } from './choices';

describe('readChoices', () => {
  const read = (link = '', lastCampuses: string[] = []) =>
    readChoices(new URLSearchParams(link), lastCampuses, new Date(2027, 0, 2));

  it('starts with the semester students pick units for next', () => {
    const next = (month: number, day: number) =>
      readChoices(new URLSearchParams(), [], new Date(2027, month - 1, day))
        .when;

    expect([next(1, 2), next(3, 31)]).toEqual(['semester-1', 'semester-1']);
    expect([next(4, 1), next(8, 31)]).toEqual(['semester-2', 'semester-2']);
    expect(next(9, 1)).toBe('semester-1');
  });

  it('takes the campus from the link, or else from the unit list', () => {
    expect(read().campus).toBe('Clayton');
    expect(read('', ['City (Melbourne)', 'Caulfield']).campus).toBe(
      'Caulfield'
    );
    expect(read('campus=Malaysia', ['Caulfield']).campus).toBe('Malaysia');
  });

  it('reads a shared link, and leaves out what it does not know', () => {
    expect(
      read(
        'campus=Peninsula&when=summer&without=tests&without=fun&without=exams&level=1&level=2&faculty=Arts&sort=subject'
      )
    ).toEqual({
      campus: 'Peninsula',
      when: 'summer',
      without: ['exams', 'tests'],
      level: ['1', '2'],
      faculty: ['Arts'],
      sort: 'subject',
    });
    expect(read('campus=Atlantis&when=never&sort=size')).toEqual(read());
  });
});
