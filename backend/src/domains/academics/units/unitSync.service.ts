import { isDeepStrictEqual } from 'util';

import type { AnyBulkWriteOperation } from 'mongoose';

import Unit from './unit.model';
import type { IUnit } from './unit.types';

/**
 * A unit as the handbook scraper writes it (backend/scrapers/unit). Files
 * scraped before the sync existed have no handbook_year, and null requisites
 * for units without any.
 */
export interface ScrapedUnit {
  title: string;
  level: number;
  credit_points: string;
  school: string;
  academic_org: string;
  sca_band: string | number;
  handbook_year?: number;
  offerings:
    | { location: string; mode: string; name: string; period: string }[]
    | null;
  requisites: {
    permission: boolean;
    prohibitions: string[];
    corequisites: { NumReq: number; units: string[] }[];
    prerequisites: { NumReq: number; units: string[] }[];
    cp_required: number;
  } | null;
}

// Everything loaded before the sync recorded years came from the 2024 handbook
const FIRST_IMPORT_YEAR = 2024;

// A scrape this much smaller than the catalogue is broken, not a real change
const MIN_SCRAPE_RATIO = 0.8;

// GitHub caps a pull request body at 65,536 characters
const MAX_LISTED = 200;

type HandbookFields = ReturnType<typeof UnitSyncService.toHandbookFields>;

class UnitSyncService {
  /**
   * The fields the handbook owns, in Unit model shape. Reviews, ratings, tags
   * and AI overviews are not among them, so a sync cannot touch those.
   */
  static toHandbookFields = (unit: ScrapedUnit) => ({
    // The handbook leaves stray whitespace around some titles
    name: unit.title.trim(),
    level: unit.level,
    creditPoints: parseInt(unit.credit_points, 10),
    school: unit.school,
    academicOrg: unit.academic_org,
    scaBand: String(unit.sca_band),
    handbookYear: unit.handbook_year,
    // "No offerings" is stored as null, which the unit list filter relies on
    offerings: unit.offerings ?? null,
    // Written out even when the unit has none: an undefined field is dropped
    // from the update, which would leave last year's requisites in place
    requisites: {
      permission: unit.requisites?.permission ?? false,
      prohibitions: unit.requisites?.prohibitions ?? [],
      corequisites: unit.requisites?.corequisites ?? [],
      prerequisites: unit.requisites?.prerequisites ?? [],
      cpRequired: unit.requisites?.cp_required ?? 0,
    },
  });

  /**
   * Whether a scrape says something new about a unit in the database. A new
   * handbook year alone is not news: it changes on every unit at once.
   */
  static hasChanged = (scraped: HandbookFields, unit: Partial<IUnit>) => {
    const stored = {
      name: unit.name?.trim(),
      level: unit.level,
      creditPoints: unit.creditPoints,
      school: unit.school,
      academicOrg: unit.academicOrg,
      scaBand: unit.scaBand,
      offerings: unit.offerings ?? null,
      // Units loaded before the sync existed can lack some of these
      requisites: {
        permission: false,
        prohibitions: [],
        corequisites: [],
        prerequisites: [],
        cpRequired: 0,
        ...unit.requisites,
      },
    };
    // Mongoose adds an _id to every offering and requisite it stores
    const ignored = ['_id', 'handbookYear'];
    const plain = (fields: object) =>
      JSON.parse(
        JSON.stringify(fields, (key, value) =>
          ignored.includes(key) ? undefined : value
        )
      );
    return !isDeepStrictEqual(plain(scraped), plain(stored));
  };

  /**
   * Bring the units collection in line with a handbook scrape, keyed by unit
   * code. Scraped units are updated or added. Units missing from the scrape
   * are kept with everything on them: they lose their offerings and are marked
   * discontinued. Nothing is ever deleted.
   *
   * With `write` off it only reports what it would do.
   */
  static sync = async (
    scraped: Record<string, ScrapedUnit>,
    { write = false } = {}
  ) => {
    const units = Object.entries(scraped).map(([code, unit]) => ({
      code: code.toLowerCase(),
      unit,
    }));
    const inHandbook = new Set(units.map(({ code }) => code));

    const existing = await Unit.find(
      {},
      'unitCode discontinued name level creditPoints school academicOrg scaBand offerings requisites'
    )
      .lean()
      .exec();
    const current = existing.filter((unit) => !unit.discontinued);
    if (units.length < current.length * MIN_SCRAPE_RATIO) {
      throw new Error(
        `The scrape has ${units.length} units but the database has ` +
          `${current.length} current ones. Refusing to sync.`
      );
    }
    const known = new Map(existing.map((unit) => [unit.unitCode, unit]));
    const gone = existing.filter((unit) => !inHandbook.has(unit.unitCode));

    const now = new Date();
    const operations: AnyBulkWriteOperation[] = [
      ...units.map(({ code, unit }) => {
        const fields = this.toHandbookFields(unit);
        const stored = known.get(code);
        const changed =
          !stored || stored.discontinued || this.hasChanged(fields, stored);
        return {
          updateOne: {
            filter: { unitCode: code },
            update: {
              $set: {
                ...fields,
                discontinued: false,
                ...(changed && { handbookChangedAt: now }),
              },
            },
            upsert: true,
          },
        };
      }),
      ...gone.map(({ unitCode, discontinued }) => ({
        updateOne: {
          filter: { unitCode },
          update: {
            $set: {
              offerings: null,
              discontinued: true,
              ...(!discontinued && { handbookChangedAt: now }),
            },
          },
        },
      })),
    ];

    if (write) {
      await Unit.bulkWrite(operations, {
        ordered: false,
        throwOnValidationError: true,
      });
      await Unit.updateMany(
        { handbookYear: { $exists: false } },
        { $set: { handbookYear: FIRST_IMPORT_YEAR } }
      );
    }

    return {
      written: write,
      added: units.filter(({ code }) => !known.has(code)).length,
      updated: units.filter(({ code }) => known.has(code)).length,
      discontinued: gone.length,
      newlyDiscontinued: gone.filter((unit) => !unit.discontinued).length,
    };
  };

  /**
   * Describe in Markdown what a new scrape changes relative to the last one.
   * This is the body of the refresh pull request, written for its reviewer.
   */
  static describeChanges = (
    before: Record<string, ScrapedUnit>,
    after: Record<string, ScrapedUnit>
  ) => {
    const yearOf = (scrape: Record<string, ScrapedUnit>) =>
      Object.values(scrape)[0]?.handbook_year ?? FIRST_IMPORT_YEAR;

    const added = Object.keys(after).filter((code) => !(code in before));
    const gone = Object.keys(before).filter((code) => !(code in after));
    const changed = (field: keyof ScrapedUnit) =>
      Object.keys(after).filter(
        (code) =>
          code in before &&
          JSON.stringify(before[code][field]) !==
            JSON.stringify(after[code][field])
      );
    const title = (scrape: Record<string, ScrapedUnit>, code: string) =>
      scrape[code].title.trim();
    const renamed = changed('title').filter(
      (code) => title(before, code) !== title(after, code)
    );

    const list = (title: string, lines: string[]) =>
      lines.length === 0
        ? []
        : [
            `<details><summary>${title} (${lines.length})</summary>`,
            '',
            ...lines.slice(0, MAX_LISTED).map((line) => `- ${line}`),
            ...(lines.length > MAX_LISTED
              ? [`- and ${lines.length - MAX_LISTED} more`]
              : []),
            '',
            '</details>',
            '',
          ];

    return [
      `Unit data from the ${yearOf(after)} handbook. It replaces data from the ${yearOf(before)} handbook.`,
      '',
      'Merging this runs the "Sync unit data" workflow, which writes the data to production. Units are updated or added by unit code. Units that are gone from the handbook are kept with their reviews and marked discontinued.',
      '',
      '| Change | Units |',
      '|---|---|',
      `| In this scrape | ${Object.keys(after).length} |`,
      `| Added | ${added.length} |`,
      `| Gone from the handbook | ${gone.length} |`,
      `| Renamed | ${renamed.length} |`,
      `| Offerings changed | ${changed('offerings').length} |`,
      `| Requisites changed | ${changed('requisites').length} |`,
      '',
      ...list(
        'Units gone from the handbook',
        gone.map((code) => `${code} ${title(before, code)}`)
      ),
      ...list(
        'Added units',
        added.map((code) => `${code} ${title(after, code)}`)
      ),
      ...list(
        'Renamed units',
        renamed.map(
          (code) =>
            `${code}: "${title(before, code)}" is now "${title(after, code)}"`
        )
      ),
    ].join('\n');
  };
}

export default UnitSyncService;
