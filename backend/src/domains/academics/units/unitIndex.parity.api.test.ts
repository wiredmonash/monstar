import fs from 'fs';

import mongoose from 'mongoose';
import request from 'supertest';

import { Unit, UnitSyncService } from '@domains/academics/units';
import type { ScrapedUnit } from '@domains/academics/units';

/**
 * The unit list searches in the browser (unit-index.ts in the frontend) and
 * falls back to GET /units/filter. This asks both the same questions about the
 * whole catalogue. Imported by URL, because the frontend is outside this
 * package's rootDir.
 */
const FRONTEND = new URL(
  '../../../../../frontend/src/app/features/units/',
  import.meta.url
);
const DATA = new URL(
  '../../../docs/sample-data/processed_units.json',
  import.meta.url
);

// Always the same "random" numbers, so a failure can be repeated
let seed = 1;
const random = (below: number) => {
  seed = (seed * 48271) % 2147483647;
  return seed % below;
};
const pick = <T>(list: readonly T[]) => list[random(list.length)];
const some = <T>(list: readonly T[]) =>
  random(5) ? [] : Array.from({ length: 1 + random(2) }, () => pick(list));

const NONE = {
  offset: 0,
  limit: 24,
  search: '',
  sort: 'Alphabetic',
  showReviewed: false,
  showUnreviewed: false,
  hideNoOfferings: false,
  selectedFaculties: [] as string[],
  selectedSemesters: [] as string[],
  selectedCampuses: [] as string[],
  selectedLevels: [] as string[],
};
type Filters = typeof NONE;

/** The request the frontend's GetUnitService makes. */
const askServer = async (f: Filters) => {
  const query = new URLSearchParams({
    offset: String(f.offset),
    limit: String(f.limit),
    search: f.search,
    sort: f.sort,
    showReviewed: String(f.showReviewed),
    showUnreviewed: String(f.showUnreviewed),
    hideNoOfferings: String(f.hideNoOfferings),
  });
  f.selectedFaculties.forEach((v) => query.append('faculty', v));
  f.selectedSemesters.forEach((v) => query.append('semesters', v));
  f.selectedCampuses.forEach((v) => query.append('campuses', v));
  f.selectedLevels.forEach((v) => query.append('level', v));
  const { status, body } = await request(global.app).get(
    `/api/v2/units/filter?${query}`
  );
  if (status === 404) return { total: 0, units: [] };
  expect(status).toBe(200);
  return { total: body.total, units: body.units.map(toCard) };
};

const toCard = (unit: any) => ({
  unitCode: unit.unitCode,
  name: unit.name,
  rating: unit.avgOverallRating,
  reviews: unit.reviews.length,
  tags: unit.tags ?? [],
  handbookYear: unit.handbookYear,
  discontinued: unit.discontinued,
  offerings: [
    ...new Set(
      (unit.offerings ?? []).map((o: any) => `${o.period} at ${o.location}`)
    ),
  ],
});

describe('the unit list in the browser and GET /units/filter', () => {
  let index: {
    find: (f: Filters) => any;
    reviewedIn: (faculty: string) => number;
  };
  let units: Record<string, ScrapedUnit>;
  let menus: { SEMESTER_GROUPS: { items: string[] }[]; CAMPUSES: string[] };

  beforeEach(async () => {
    seed = 1;
    units = JSON.parse(fs.readFileSync(DATA, 'utf-8'));
    // Drops two fixture units from the handbook, which leaves them discontinued
    delete units.ACB1120;
    delete units.ACB2420;
    await UnitSyncService.sync(units, { write: true });
    await Unit.bulkWrite(
      Array.from({ length: 130 }, () => {
        const reviews = Array.from(
          { length: 1 + random(12) },
          () => new mongoose.Types.ObjectId()
        );
        return {
          updateOne: {
            filter: { unitCode: pick(Object.keys(units)).toLowerCase() },
            update: {
              reviews,
              avgOverallRating:
                (reviews.length + random(4 * reviews.length + 1)) /
                reviews.length,
              tags: random(5) ? [] : ['most-reviews'],
            },
          },
        };
      })
    );

    const [handbook, live] = await Promise.all(
      ['index', 'live'].map(
        async (path) =>
          (await request(global.app).get(`/api/v2/units/${path}`)).body
      )
    );
    const { UnitIndex } = await import(
      /* @vite-ignore */ new URL('unit-list/unit-index.ts', FRONTEND).href
    );
    menus = await import(/* @vite-ignore */ new URL('enums.ts', FRONTEND).href);
    index = new UnitIndex(handbook);
    (index as any).setLive(live);
  });

  const askBrowser = (f: Filters) => {
    const { total, units } = index.find(f);
    return { total, units: units.map(toCard) };
  };

  it('give the same units in the same order for 300 mixed queries', async () => {
    const codes = Object.keys(units);
    const semesters = menus.SEMESTER_GROUPS.flatMap((group) => group.items);
    const faculties = ['Arts', 'Law', 'Science', 'Information Technology'];
    let answered = 0;

    for (let n = 0; n < 300; n++) {
      const unit = units[pick(codes)];
      const from = random(Math.max(1, unit.title.trim().length - 3));
      const search = [
        '',
        '',
        pick(codes).slice(0, 3 + random(5)),
        unit.title.trim().slice(from, from + 2 + random(10)),
        unit.title.trim().toUpperCase(),
        pick(['(', '.*', '’', '&', 'a', '  ', '1:']),
      ][random(6)];
      const filters: Filters = {
        ...NONE,
        search,
        offset: random(3) ? 0 : 24 * random(4),
        sort: pick([
          'Alphabetic',
          'Most Reviews',
          'Highest Overall',
          'Lowest Overall',
        ]),
        showReviewed: !random(8),
        showUnreviewed: !random(8),
        hideNoOfferings: !random(4),
        selectedFaculties: some(faculties),
        selectedSemesters: some(semesters),
        selectedCampuses: some(menus.CAMPUSES),
        selectedLevels: some(['1', '2', '3', '4', '5', '6']),
      };

      const server = await askServer(filters);
      const browser = askBrowser(filters);
      // The backend sends no total with a page past the end
      if (!server.units.length) browser.total = 0;
      expect(browser, JSON.stringify(filters)).toEqual(server);
      if (server.units.length) answered++;
    }
    // Most questions must have an answer, or the comparison proves little
    expect(answered).toBeGreaterThan(100);
  });

  it('count the same units with reviews in each faculty', async () => {
    const faculties = [
      ...new Set(Object.values(units).map((unit) => unit.school)),
    ]
      .filter((school) => school.startsWith('Faculty of '))
      .map((school) => school.slice('Faculty of '.length));
    expect(faculties).toHaveLength(10);

    const counted: number[] = [];
    for (const faculty of faculties) {
      const { total } = await askServer({
        ...NONE,
        showReviewed: true,
        selectedFaculties: [faculty],
      });
      expect(index.reviewedIn(faculty), faculty).toBe(total);
      counted.push(total);
    }
    expect(Math.max(...counted)).toBeGreaterThan(1);
  });

  it('differ only where nothing holds the search as typed', async () => {
    for (const [search, code, close] of [
      ['algoritms', 'fit2115', true],
      ['algorihtms', 'fit2115', true],
      ['fit 2115', 'fit2115', false],
      ['intro to programing', 'fit9136', true],
      ['programming introduction', 'fit9136', false],
    ] as const) {
      const filters = { ...NONE, search, limit: 100 };
      const found = index.find(filters);

      expect((await askServer(filters)).total, search).toBe(0);
      expect(
        found.units.map((unit: any) => unit.unitCode),
        search
      ).toContain(code);
      expect(found.close, search).toBe(close);
    }
  });
});
