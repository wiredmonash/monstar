import { FilterData } from '../unit.model';
import { IndexColumns, typos, UnitIndex } from './unit-index';

const HANDBOOK: IndexColumns = {
  codes: ['fit2004', 'fit1045', 'arts101', 'law1111'],
  names: [
    'Algorithms and data structures',
    'Introduction to programming',
    'Writer’s voice',
    'Contracts',
  ],
  levels: [2, 1, 1, 1],
  school: [0, 0, 1, 2],
  offering: [0, 1, 2, 0],
  years: [2027, 2027, 2024, 2027],
  discontinued: [2],
  schools: ['Faculty of Information Technology', 'Faculty of Arts', 'Library'],
  periods: ['First semester', 'Second semester'],
  locations: ['Clayton', 'Malaysia'],
  // Semester 1 at Clayton and semester 2 in Malaysia, then semester 2 at Clayton
  offerings: [[0, 0, 1, 1], [1, 0], null],
};

const filters = (changes: Partial<FilterData> = {}): FilterData => ({
  offset: 0,
  limit: 24,
  search: '',
  sort: 'Alphabetic',
  showReviewed: false,
  showUnreviewed: false,
  hideNoOfferings: false,
  selectedFaculties: [],
  selectedSemesters: [],
  selectedCampuses: [],
  selectedLevels: [],
  ...changes,
});

// The backend's unitIndex.parity.api.test.ts compares all of this with the
// real endpoint. These specs name the rules one by one.
describe('UnitIndex', () => {
  let index: UnitIndex;
  const codes = (changes: Partial<FilterData>) =>
    index.find(filters(changes)).units.map((unit) => unit.unitCode);

  beforeEach(() => {
    index = new UnitIndex(HANDBOOK);
    index.setLive({
      fit1045: [3, 2.5, ['wam-booster' as never]],
      law1111: [1, 5, []],
    });
  });

  it('sorts units without reviews last, whichever way ratings go', () => {
    expect(codes({ sort: 'Most Reviews' })[0]).toBe('fit1045');
    expect(codes({ sort: 'Highest Overall' })).toEqual([
      'law1111',
      'fit1045',
      'fit2004',
      'arts101',
    ]);
    expect(codes({ sort: 'Lowest Overall' }).slice(0, 2)).toEqual([
      'fit1045',
      'law1111',
    ]);
  });

  it('needs one offering to match both the semester and the campus', () => {
    const selectedCampuses = ['Clayton'];
    expect(
      codes({ selectedCampuses, selectedSemesters: ['Second semester'] })
    ).toEqual(['fit1045']);
    expect(codes({ hideNoOfferings: true })).not.toContain('arts101');
  });

  it('pages through the matches and counts them all', () => {
    const found = index.find(filters({ offset: 2, limit: 1 }));
    expect(found.total).toBe(4);
    expect(found.units.map((unit) => unit.unitCode)).toEqual(['fit2004']);
  });

  it('gives a card everything it shows', () => {
    expect(index.find(filters({ search: 'fit1045' })).units[0]).toEqual({
      unitCode: 'fit1045',
      name: 'Introduction to programming',
      avgOverallRating: 2.5,
      reviews: ['', '', ''],
      tags: ['wam-booster' as never],
      offerings: [{ period: 'Second semester', location: 'Clayton' }],
      handbookYear: 2027,
      discontinued: false,
    });
  });

  it('shows a new review as soon as the live part has it', () => {
    index.find(filters({ sort: 'Most Reviews' }));
    index.setLive({ arts101: [9, 4, []] });

    const [first] = index.find(filters({ sort: 'Most Reviews' })).units;
    expect(first.unitCode).toBe('arts101');
    expect(first.reviews.length).toBe(9);
  });

  it('counts the units with reviews in each faculty', () => {
    // Tags or a rating without a review do not count
    index.setLive({ fit1045: [3, 2.5, []], fit2004: [0, 4, []] });
    expect(index.reviewedIn('Information Technology')).toBe(1);
    expect(index.reviewedIn('Arts')).toBe(0);
    expect(index.reviewedIn('Science')).toBe(0);

    index.setLive({ fit1045: [3, 2.5, []], arts101: [1, 4, []] });
    expect(index.reviewedIn('Arts')).toBe(1);
  });

  it('finds the nearest units when nothing holds the search as typed', () => {
    const near = (search: string) => {
      const { units, close } = index.find(filters({ search }));
      return [close, ...units.map((unit) => unit.unitCode)];
    };
    expect(near('algoritms')).toEqual([true, 'fit2004']);
    expect(near('intro to programing')).toEqual([true, 'fit1045']);
    expect(near('fit 2004')).toEqual([false, 'fit2004']);
    expect(near('2004 algo')).toEqual([false, 'fit2004']);
    expect(near('zebra')).toEqual([false]);
    expect(near('(')).toEqual([false]);
  });

  it('keeps to the filters instead of offering near matches from elsewhere', () => {
    // fit2004 holds the search, so a typo is not why the page is empty
    expect(codes({ search: 'fit2004', selectedLevels: ['1'] })).toEqual([]);
  });
});

describe('typos', () => {
  it('counts a missing, added, wrong or swapped letter as one', () => {
    expect(typos('algoritms', 'algorithms')).toBe(1);
    expect(typos('programmming', 'programming')).toBe(1);
    expect(typos('physocs', 'physics')).toBe(1);
    expect(typos('physcis', 'physics')).toBe(1);
  });

  it('compares with the start of longer words', () => {
    expect(typos('intro', 'introduction')).toBe(0);
    expect(typos('algort', 'algorithms')).toBe(1);
  });

  it('allows none in short words and numbers', () => {
    const none = typos('zebra', 'algorithms');
    expect(typos('lwa', 'law')).toBe(none);
    expect(typos('2005', '2004')).toBe(none);
    expect(typos('fit2005', 'fit2004')).toBe(none);
  });
});
