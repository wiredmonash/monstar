import {
  buildFilterQuery,
  Unit,
  UnitSyncService,
} from '@domains/academics/units';
import type { ScrapedUnit } from '@domains/academics/units';

const scrapedUnit = (overrides: Partial<ScrapedUnit> = {}): ScrapedUnit => ({
  // With the stray whitespace the handbook leaves on some titles
  title: ' Data structures and algorithms 1 ',
  level: 2,
  credit_points: '6',
  school: 'Faculty of Information Technology',
  academic_org: 'Faculty of Information Technology',
  sca_band: 2,
  handbook_year: 2027,
  offerings: [
    {
      location: 'Clayton',
      mode: 'On-campus',
      name: 'S1-01-CLAYTON-ON-CAMPUS',
      period: 'First semester',
    },
  ],
  requisites: {
    permission: false,
    prohibitions: [],
    corequisites: [],
    prerequisites: [{ NumReq: 1, units: ['FIT1045', 'FIT1053'] }],
    cp_required: 12,
  },
  ...overrides,
});

/** A scrape holding every fixture unit, keyed the way the scraper keys them */
const scrapeOfDatabase = async () => {
  const units = await Unit.find({}, 'unitCode').lean();
  return Object.fromEntries(
    units.map((unit) => [unit.unitCode.toUpperCase(), scrapedUnit()])
  );
};

describe(UnitSyncService.name, () => {
  describe(UnitSyncService.sync.name, () => {
    it('should update handbook fields and leave reviews, ratings, tags and the AI overview alone', async () => {
      // arrange
      const before = (await Unit.findOne({ unitCode: 'acb1120' }).lean())!;
      const scrape = await scrapeOfDatabase();
      // act
      await UnitSyncService.sync(scrape, { write: true });
      // assert
      const after = (await Unit.findOne({ unitCode: 'acb1120' }).lean())!;
      expect(after).toMatchObject({
        name: 'Data structures and algorithms 1',
        level: 2,
        scaBand: '2',
        handbookYear: 2027,
        discontinued: false,
      });
      expect(after.offerings!.map((o) => o.name)).toEqual([
        'S1-01-CLAYTON-ON-CAMPUS',
      ]);
      expect(after.requisites!.cpRequired).toBe(12);
      expect(after.requisites!.prerequisites![0].units).toEqual([
        'FIT1045',
        'FIT1053',
      ]);

      expect(after._id).toEqual(before._id);
      expect(after.reviews).toHaveLength(7);
      expect(after.reviews).toEqual(before.reviews);
      expect(after.avgOverallRating).toBe(before.avgOverallRating);
      expect(after.tags).toEqual(['most-reviews']);
      expect(after.aiOverview).toEqual(before.aiOverview);
    });

    it('should clear the requisites of a unit that no longer has any', async () => {
      // arrange
      const scrape = await scrapeOfDatabase();
      await UnitSyncService.sync(scrape, { write: true });
      scrape['ACB1120'] = scrapedUnit({ requisites: null });
      // act
      await UnitSyncService.sync(scrape, { write: true });
      // assert
      const after = (await Unit.findOne({ unitCode: 'acb1120' }).lean())!;
      expect(after.requisites!.prerequisites).toEqual([]);
      expect(after.requisites!.cpRequired).toBe(0);
    });

    it('should add a unit that is new in the handbook, with no reviews', async () => {
      // arrange
      const scrape = {
        ...(await scrapeOfDatabase()),
        FIT2115: scrapedUnit({ offerings: null }),
      };
      // act
      const result = await UnitSyncService.sync(scrape, { write: true });
      // assert
      expect(result).toMatchObject({ added: 1, updated: 11, discontinued: 0 });
      const added = (await Unit.findOne({ unitCode: 'fit2115' }).lean())!;
      expect(added).toMatchObject({
        name: 'Data structures and algorithms 1',
        creditPoints: 6,
        reviews: [],
        avgOverallRating: 0,
        offerings: null,
      });
    });

    it('should keep a unit that left the handbook, without offerings', async () => {
      // arrange
      const before = (await Unit.findOne({ unitCode: 'fit1049' }).lean())!;
      const { FIT1049: _gone, ...scrape } = await scrapeOfDatabase();
      // act
      const result = await UnitSyncService.sync(scrape, { write: true });
      // assert
      expect(result).toMatchObject({ discontinued: 1, newlyDiscontinued: 1 });
      const after = (await Unit.findOne({ unitCode: 'fit1049' }).lean())!;
      expect(after.discontinued).toBe(true);
      expect(after.offerings).toBeNull();
      // Its data was loaded before years were recorded
      expect(after.handbookYear).toBe(2024);
      expect(after.name).toBe('IT professional practice');
      expect(after.reviews).toEqual(before.reviews);
      expect(after.tags).toEqual(['controversial']);
      expect(after.aiOverview).toEqual(before.aiOverview);

      // The unit list's "hide no offerings" filter now hides it
      const listed = await Unit.find(
        buildFilterQuery({ hideNoOfferings: 'true' }),
        'unitCode'
      ).lean();
      expect(listed).toHaveLength(10);
      expect(listed.map((unit) => unit.unitCode)).not.toContain('fit1049');
    });

    it('should link a unit to the new unit that prohibits it, once it has left the handbook', async () => {
      // arrange
      const database = await scrapeOfDatabase();
      const { FIT1049: _old, ...withoutOld } = database;
      const prohibiting = scrapedUnit({
        requisites: { ...scrapedUnit().requisites!, prohibitions: ['FIT1049'] },
      });
      const links = async () => {
        const old = (await Unit.findOne({ unitCode: 'fit1049' }).lean())!;
        const successor = (await Unit.findOne({ unitCode: 'fit2115' }).lean())!;
        return {
          discontinued: old.discontinued,
          replacedBy: old.replacedBy,
          replaces: successor.replaces,
        };
      };
      const sync = (scrape: Record<string, ScrapedUnit>) =>
        UnitSyncService.sync(scrape, { write: true });

      // act: FIT2115 arrives prohibiting FIT1049, which is taught out for a year
      await sync({ ...database, FIT2115: prohibiting });
      // assert: recorded, but FIT1049 is not replaced yet
      expect(await links()).toEqual({
        discontinued: false,
        replacedBy: ['fit2115'],
        replaces: [],
      });

      // act: FIT1049 leaves, and the handbook no longer lists the prohibition
      const result = await sync({ ...withoutOld, FIT2115: scrapedUnit() });
      // assert
      expect(result.replaced).toBe(1);
      expect(await links()).toEqual({
        discontinued: true,
        replacedBy: ['fit2115'],
        replaces: ['fit1049'],
      });

      // act: FIT1049 comes back
      await sync({ ...database, FIT2115: scrapedUnit() });
      // assert
      expect((await links()).discontinued).toBe(false);
      expect((await links()).replaces).toEqual([]);
    });

    it('should not take a long-standing unit that prohibits a discontinued one for its replacement', async () => {
      // arrange: ACB1120 has been in the catalogue all along
      const { FIT1049: _gone, ...scrape } = await scrapeOfDatabase();
      scrape.ACB1120 = scrapedUnit({
        requisites: { ...scrapedUnit().requisites!, prohibitions: ['FIT1049'] },
      });
      // act
      const result = await UnitSyncService.sync(scrape, { write: true });
      // assert
      expect(result).toMatchObject({ discontinued: 1, replaced: 0 });
      const gone = (await Unit.findOne({ unitCode: 'fit1049' }).lean())!;
      expect(gone.replacedBy).toEqual([]);
    });

    it('should refuse a scrape far smaller than the catalogue', async () => {
      // act + assert
      await expect(
        UnitSyncService.sync({ FIT2115: scrapedUnit() }, { write: true })
      ).rejects.toThrow('Refusing to sync');
      expect(await Unit.countDocuments({ discontinued: true })).toBe(0);
      expect(await Unit.exists({ unitCode: 'fit2115' })).toBeNull();
    });

    it('should only report what it would do unless told to write', async () => {
      // arrange
      const { FIT1049: _gone, ...scrape } = await scrapeOfDatabase();
      // act
      const result = await UnitSyncService.sync({
        ...scrape,
        FIT2115: scrapedUnit(),
      });
      // assert
      expect(result).toEqual({
        written: false,
        added: 1,
        updated: 10,
        discontinued: 1,
        newlyDiscontinued: 1,
        replaced: 0,
      });
      expect(await Unit.exists({ unitCode: 'fit2115' })).toBeNull();
      const untouched = (await Unit.findOne({ unitCode: 'fit1049' }).lean())!;
      expect(untouched.offerings).toHaveLength(2);
    });
  });

  describe(UnitSyncService.describeChanges.name, () => {
    it('should count and list what a new scrape adds, drops, replaces and renames', () => {
      // arrange
      // A scrape from before handbook years were recorded
      const old = (title: string) =>
        scrapedUnit({ title, handbook_year: undefined });
      const before = {
        FIT1008: old('Fundamentals of algorithms'),
        FIT2081: old('Mobile application development'),
        FIT3175: old('Usability'),
      };
      const after = {
        FIT2115: scrapedUnit({
          requisites: {
            ...scrapedUnit().requisites!,
            prohibitions: ['FIT1008'],
          },
        }),
        FIT3175: scrapedUnit({ title: 'Usability and design' }),
      };
      // act
      const summary = UnitSyncService.describeChanges(before, after);
      // assert
      expect(summary).toContain(
        'Unit data from the 2027 handbook. It replaces data from the 2024 handbook.'
      );
      expect(summary).toContain('| Added | 1 |');
      expect(summary).toContain('| Gone from the handbook | 2 |');
      expect(summary).toContain('| Gone and replaced by another unit | 1 |');
      expect(summary).toContain('| Renamed | 1 |');
      expect(summary).toContain(
        '- FIT1008 Fundamentals of algorithms, replaced by FIT2115'
      );
      expect(summary).toContain('- FIT2081 Mobile application development');
      expect(summary).toContain('- FIT2115 Data structures and algorithms 1');
      expect(summary).toContain(
        '- FIT3175: "Usability" is now "Usability and design"'
      );
    });
  });
});
