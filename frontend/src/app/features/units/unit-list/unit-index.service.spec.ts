import { TestBed } from '@angular/core/testing';
import { FilterData } from '../unit.model';
import { UnitIndexService } from './unit-index.service';

const HANDBOOK = {
  codes: ['fit2004'],
  names: ['Algorithms and data structures'],
  levels: [2],
  school: [0],
  offering: [0],
  years: [2027],
  discontinued: [],
  schools: ['Faculty of Information Technology'],
  periods: [],
  locations: [],
  offerings: [null],
};
const FILTERS = {
  offset: 0,
  limit: 24,
  search: '',
  sort: 'Alphabetic',
  selectedFaculties: [],
  selectedSemesters: [],
  selectedCampuses: [],
} as unknown as FilterData;

describe('UnitIndexService', () => {
  let online: boolean;
  let reviews: number;
  let asked: string[];

  // A page load: nothing in memory, only what the device kept
  const visit = () => {
    TestBed.resetTestingModule();
    return TestBed.inject(UnitIndexService);
  };
  const reviewCount = (service: UnitIndexService) =>
    service.find(FILTERS)?.units[0].reviews.length;

  beforeEach(async () => {
    localStorage.clear();
    await caches.delete('units-1');
    online = true;
    reviews = 1;
    asked = [];
    spyOn(window, 'fetch').and.callFake(async (url) => {
      if (!online) throw new TypeError('Failed to fetch');
      asked.push(String(url).split('/units/')[1]);
      return new Response(
        JSON.stringify(
          String(url).endsWith('/index')
            ? HANDBOOK
            : { fit2004: [reviews, 4, []] }
        )
      );
    });
  });

  afterAll(async () => {
    localStorage.clear();
    await caches.delete('units-1');
  });

  it('answers nothing until the first download is in', async () => {
    const service = visit();
    expect(service.isCached).toBeFalse();
    expect(service.find(FILTERS)).toBeUndefined();

    await service.refresh();
    expect(reviewCount(service)).toBe(1);
  });

  it('answers offline on a later visit', async () => {
    await visit().refresh();
    online = false;

    const service = visit();
    expect(service.isCached).toBeTrue();
    await service.open();
    await service.refresh();
    expect(reviewCount(service)).toBe(1);
  });

  it('says so when a download changes the answers, and only then', async () => {
    const service = visit();
    let changes = 0;
    service.changed$.subscribe(() => changes++);

    await service.refresh();
    await service.refresh();
    expect(changes).toBe(1);

    reviews = 2;
    await service.refresh();
    expect(changes).toBe(2);
    expect(reviewCount(service)).toBe(2);
  });

  it('asks past the CDN after this device changed a review', async () => {
    const at = Date.now();
    localStorage.setItem('reviewedAt', at.toString());
    await visit().refresh();
    expect(asked.some((url) => /^live\?at=\d+$/.test(url))).toBeTrue();
    expect(asked).not.toContain('live');

    asked = [];
    localStorage.setItem('reviewedAt', (at - 11 * 60 * 1000).toString());
    await visit().refresh();
    expect(asked).toContain('live');
  });

  it('keeps the old answers when the server fails', async () => {
    const service = visit();
    await service.refresh();
    (window.fetch as jasmine.Spy).and.resolveTo(
      new Response('{"error":"down"}', { status: 500 })
    );

    await service.refresh();
    expect(reviewCount(service)).toBe(1);
  });
});
