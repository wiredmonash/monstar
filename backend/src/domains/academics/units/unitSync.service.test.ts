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
  assessments: [
    {
      name: 'Labs',
      type: 'demonstration',
      weight: 30,
      hurdle: 'threshold',
      offerings: ['First semester, Clayton'],
    },
    {
      name: 'Final exam',
      type: 'examination',
      weight: 70,
      hurdle: null,
      offerings: null,
    },
  ],
  classes: [{ type: 'Workshops', hours: 24 }],
  elective: 'open',
  conditions: ['After 2 units'],
  ...overrides,
});

const newCode = (title: string, more: Partial<ScrapedUnit> = {}) =>
  scrapedUnit({ title, new_code: true, requisites: null, ...more });

const excludes = (...prohibitions: string[]) => ({
  requisites: { ...scrapedUnit().requisites!, prohibitions },
});

const accepts = (...units: string[]) => ({
  requisites: {
    ...scrapedUnit().requisites!,
    prerequisites: [{ NumReq: 1, units }],
  },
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
        elective: 'open',
        conditions: ['After 2 units'],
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
      expect(after.assessments).toEqual(scrapedUnit().assessments);
      expect(after.classes).toEqual(scrapedUnit().classes);

      expect(after._id).toEqual(before._id);
      expect(after.reviews).toHaveLength(7);
      expect(after.reviews).toEqual(before.reviews);
      expect(after.avgOverallRating).toBe(before.avgOverallRating);
      expect(after.tags).toEqual(['most-reviews']);
      expect(after.aiOverview).toEqual(before.aiOverview);
    });

    it('should clear what a unit no longer has', async () => {
      // arrange
      const scrape = await scrapeOfDatabase();
      await UnitSyncService.sync(scrape, { write: true });
      scrape['ACB1120'] = scrapedUnit({
        requisites: null,
        assessments: null,
        classes: undefined,
        elective: undefined,
        conditions: undefined,
      });
      // act
      await UnitSyncService.sync(scrape, { write: true });
      // assert
      const after = (await Unit.findOne({ unitCode: 'acb1120' }).lean())!;
      expect(after.requisites!.prerequisites).toEqual([]);
      expect(after.requisites!.cpRequired).toBe(0);
      expect(after.assessments).toEqual([]);
      expect(after.classes).toEqual([]);
      expect(after.elective).toBeNull();
      expect(after.conditions).toEqual([]);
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

    it('should date only the units whose handbook entry changed', async () => {
      const changedAt = async (unitCode: string) =>
        (await Unit.findOne({ unitCode }).lean())?.handbookChangedAt;
      const { FIT1049: gone, ...scrape } = await scrapeOfDatabase();
      await UnitSyncService.sync({ ...scrape, FIT1049: gone }, { write: true });
      const longAgo = new Date('2020-01-01');
      await Unit.updateMany({}, { handbookChangedAt: longAgo });

      const nextYear = Object.fromEntries(
        Object.keys(scrape).map((code) => [
          code,
          scrapedUnit({ handbook_year: 2028 }),
        ])
      );
      nextYear['ACB1120'] = scrapedUnit(accepts('FIT2173', 'FIT1049'));
      nextYear['FIT2173'] = newCode('Web apps', excludes('FIT1049'));
      await UnitSyncService.sync(nextYear, { write: true });

      expect(await changedAt('acb1020')).toEqual(longAgo);
      expect((await Unit.findOne({ unitCode: 'acb1020' }))?.handbookYear).toBe(
        2028
      );
      for (const unitCode of ['acb1120', 'fit1049', 'fit2173']) {
        expect(Number(await changedAt(unitCode))).toBeGreaterThan(
          Number(longAgo)
        );
      }

      await Unit.updateMany({}, { handbookChangedAt: longAgo });
      await UnitSyncService.sync(nextYear, { write: true });
      expect(await changedAt('fit1049')).toEqual(longAgo);
      expect(await changedAt('fit2173')).toEqual(longAgo);
      await UnitSyncService.sync(
        { ...nextYear, FIT1049: scrapedUnit({ offerings: null }) },
        { write: true }
      );
      expect(await changedAt('fit1049')).not.toEqual(longAgo);
    });

    it('should mark units that are taught for the first time, until the next handbook', async () => {
      // arrange
      const { FIT1049: _gone, ...older } = await scrapeOfDatabase();
      const scrape = {
        ...older,
        LAW4575: newCode('Outer space law'),
        LAW5575: newCode('Outer space law', excludes('LAW4575')),
        ATS2999: newCode('Ghost towns'),
        FIT2115: newCode('Data structures & algorithms 1'),
        FIT2173: newCode('IT Professional Practice'),
        FIT3234: newCode('Algorithms', excludes('FIT2095 ')),
        FIT3235: newCode('Quantum computing', { offerings: null }),
      };
      const marked = async () => {
        const units = await Unit.find({ newIn: { $ne: null } })
          .sort('unitCode')
          .lean();
        return units.map(({ unitCode, newIn }) => `${unitCode} ${newIn}`);
      };
      // act + assert
      await UnitSyncService.sync(scrape, { write: true });
      expect(await marked()).toEqual([
        'ats2999 2027',
        'law4575 2027',
        'law5575 2027',
      ]);

      const { ATS2999: _dropped, ...refreshed } = scrape;
      await UnitSyncService.sync(refreshed, { write: true });
      expect(await marked()).toEqual(['law4575 2027', 'law5575 2027']);

      const nextHandbook = Object.fromEntries(
        Object.entries(refreshed).map(([code, { new_code: _old, ...unit }]) => [
          code,
          { ...unit, handbook_year: 2028 },
        ])
      );
      await UnitSyncService.sync(
        {
          ...nextHandbook,
          SCI1001: newCode('Dinosaurs', { handbook_year: 2028 }),
          SCI1002: newCode('Outer space law', { handbook_year: 2028 }),
        },
        { write: true }
      );
      expect(await marked()).toEqual(['sci1001 2028']);
    });

    it('should link a unit with its prerequisites and with the units it leads to', async () => {
      // arrange
      const needs = (units: string[], rule?: string) =>
        scrapedUnit({
          requisites: {
            ...scrapedUnit().requisites!,
            prerequisites: [{ NumReq: 1, units, rule }],
          },
        });
      const rule = 'FIT1049 or (FIT2095 and FIT9999)';
      const { FIT1049: _gone, ...older } = await scrapeOfDatabase();
      const scrape = {
        ...older,
        FIT3155: needs(['FIT1049', 'FIT2095 ', 'FIT9999'], rule),
        FIT3171: needs(['FIT2095', 'ACB1…']),
      };
      const stored = async (unitCode: string) =>
        (await Unit.findOne({ unitCode }).lean())!;
      // act
      await UnitSyncService.sync(scrape, { write: true });
      // assert
      const fit3155 = await stored('fit3155');
      const fit3171 = await stored('fit3171');
      expect(fit3155.requisites!.prerequisites![0].rule).toBe(rule);
      expect(fit3155.knownPrerequisites).toEqual(['fit1049', 'fit2095']);
      expect(fit3171.knownPrerequisites).toEqual(['fit2095']);
      expect((await stored('fit2095')).leadsTo).toEqual(['fit3155', 'fit3171']);
      expect((await stored('fit1049')).leadsTo).toEqual(['fit3155']);

      const { FIT3171: _dropped, ...refreshed } = scrape;
      await UnitSyncService.sync(refreshed, { write: true });
      expect((await stored('fit2095')).leadsTo).toEqual(['fit3155']);
    });

    it('should link a unit with the older one it took over from, until that one is back', async () => {
      // arrange
      const {
        FIT1049: _gone,
        FIT2095: _gone2,
        ...older
      } = await scrapeOfDatabase();
      const scrape = {
        ...older,
        FIT2173: newCode('IT Professional Practice'),
        FIT3234: newCode('Web apps', excludes('FIT2095 ')),
        FIT3155: scrapedUnit({
          title: 'Large web apps',
          ...accepts('FIT3234', 'FIT2095'),
        }),
      };
      const links = async () => {
        const units = await Unit.find().sort('unitCode').lean();
        return units.flatMap(({ unitCode, tookOver, replacedBy }) => [
          ...(tookOver
            ? [`${unitCode} from ${tookOver.from} in ${tookOver.year}`]
            : []),
          ...(replacedBy?.length ? [`${unitCode} by ${replacedBy}`] : []),
        ]);
      };
      const found = [
        'fit1049 by fit2173',
        'fit2095 by fit3234',
        'fit2173 from fit1049 in 2027',
        'fit3234 from fit2095 in 2027',
      ];
      // act + assert
      await UnitSyncService.sync(scrape, { write: true });
      expect(await links()).toEqual(found);
      expect(await Unit.exists({ newIn: { $ne: null } })).toBeNull();

      const { FIT3155: _proof, ...unproven } = scrape;
      await UnitSyncService.sync(unproven, { write: true });
      expect(await links()).toEqual([found[0], found[2]]);
      await UnitSyncService.sync(scrape, { write: true });

      const nextHandbook = Object.fromEntries(
        Object.entries(scrape).map(([code, { new_code: _old, ...unit }]) => [
          code,
          { ...unit, handbook_year: 2028 },
        ])
      );
      await UnitSyncService.sync(nextHandbook, { write: true });
      expect(await links()).toEqual(found);

      await UnitSyncService.sync(
        { ...nextHandbook, FIT1049: scrapedUnit({ handbook_year: 2028 }) },
        { write: true }
      );
      expect(await links()).toEqual([found[1], found[3]]);
    });

    it('should not link units unless the handbook proves it', async () => {
      // arrange
      const {
        FIT1049: _gone,
        FIT2095: _gone2,
        ...older
      } = await scrapeOfDatabase();
      const alike = scrapedUnit({
        title: 'Large web apps',
        ...accepts('FIT3001', 'FIT3003', 'FIT2095'),
      });
      const linked = async (units: Record<string, ScrapedUnit>) => {
        await UnitSyncService.sync({ ...older, ...units }, { write: true });
        const found = await Unit.find({ tookOver: { $ne: null } }).lean();
        return found.map(({ unitCode }) => unitCode);
      };
      // act + assert
      expect(
        await linked({
          FIT3155: alike,
          FIT3001: newCode('Web apps', excludes('FIT2095')),
          FIT3002: newCode('Cloud apps', excludes('FIT2095')),
          FIT3003: newCode('Phone apps', excludes('FIT2095', 'FIT5145')),
          FIT3004: newCode('Full stack development', { offerings: null }),
          FIT3005: scrapedUnit({ title: 'IT professional practice' }),
        })
      ).toEqual(['fit3001']);

      const keepsOldCode = {
        FIT3155: alike,
        FIT3001: newCode('Web apps', excludes('FIT2095')),
        FIT2095: scrapedUnit({ title: 'Full stack development' }),
      };
      const name = 'IT professional practice';
      expect(await linked({ ...keepsOldCode, BTC2100: newCode(name) })).toEqual(
        []
      );
      expect(
        await linked({
          ...keepsOldCode,
          BTC2100: newCode(name, excludes('FIT1049')),
        })
      ).toEqual(['btc2100']);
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
      });
      expect(await Unit.exists({ unitCode: 'fit2115' })).toBeNull();
      const untouched = (await Unit.findOne({ unitCode: 'fit1049' }).lean())!;
      expect(untouched.offerings).toHaveLength(2);
    });
  });

  describe(UnitSyncService.describeChanges.name, () => {
    it('should count and list what a new scrape adds, drops and renames', () => {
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
        FIT2115: scrapedUnit({ new_code: true, ...excludes('FIT1008') }),
        FIT3175: scrapedUnit({
          title: 'Usability and design',
          ...accepts('FIT1008', 'FIT2115'),
          assessments: [],
          classes: undefined,
          elective: undefined,
        }),
      };
      // act
      const summary = UnitSyncService.describeChanges(before, after);
      // assert
      expect(summary).toContain(
        'Unit data from the 2027 handbook. It replaces data from the 2024 handbook.'
      );
      expect(summary).toContain('| Added | 1 |');
      expect(summary).toContain('| Gone from the handbook | 2 |');
      expect(summary).toContain('| Renamed | 1 |');
      expect(summary).toContain('| Assessments changed | 1 |');
      expect(summary).toContain('| Classes changed | 1 |');
      expect(summary).toContain('| Electives changed | 1 |');
      expect(summary).toContain('- FIT1008 Fundamentals of algorithms');
      expect(summary).toContain('- FIT2081 Mobile application development');
      expect(summary).toContain('- FIT2115 Data structures and algorithms 1');
      expect(summary).toContain(
        '- FIT2115 Data structures and algorithms 1 took over from FIT1008 Fundamentals of algorithms'
      );
      expect(summary).toContain(
        '- FIT3175: "Usability" is now "Usability and design"'
      );
    });
  });
});
