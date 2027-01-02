import { isDeepStrictEqual } from 'util';

import type { AnyBulkWriteOperation } from 'mongoose';

import Unit from './unit.model';

/**
 * A unit as the handbook scraper writes it (handbook-scraper/). Files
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
  new_code?: boolean;
  offerings:
    | { location: string; mode: string; name: string; period: string }[]
    | null;
  requisites: {
    permission: boolean;
    prohibitions: string[];
    corequisites: { NumReq: number; units: string[] }[];
    prerequisites: { NumReq: number; units: string[]; rule?: string }[];
    cp_required: number;
  } | null;
  assessments?:
    | {
        name: string;
        type: string;
        weight: number | null;
        hurdle: string | null;
        offerings: string[] | null;
      }[]
    | null;
  classes?: { type: string; hours: number }[];
  elective?: 'open' | 'ask';
  conditions?: string[];
}

// Everything loaded before the sync recorded years came from the 2024 handbook
const FIRST_IMPORT_YEAR = 2024;

// A scrape this much smaller than the catalogue is broken, not a real change
const MIN_SCRAPE_RATIO = 0.8;

// GitHub caps a pull request body at 65,536 characters
const MAX_LISTED = 200;

const plainName = (name: string) =>
  name
    .toLowerCase()
    .replaceAll('&', 'and')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const plainCode = (code: string) => code.trim().toLowerCase();

const prerequisitesOf = ({ requisites }: ScrapedUnit) => {
  const codes = (requisites?.prerequisites ?? []).flatMap(({ units }) => units);
  return [...new Set(codes.map(plainCode))];
};

const isSimilarCode = (code: string, other: string) =>
  code.slice(0, 3) === other.slice(0, 3) || code.slice(3) === other.slice(3);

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
    assessments: unit.assessments ?? [],
    classes: unit.classes ?? [],
    elective: unit.elective ?? null,
    conditions: unit.conditions ?? [],
  });

  static hasChanged = (scraped: object, stored: object) => {
    const ignored = [
      '_id',
      'unitCode',
      'discontinued',
      'handbookYear',
      'tookOver',
    ];
    const plain = (fields: object) =>
      JSON.parse(
        JSON.stringify(fields, (key, value) =>
          ignored.includes(key) ? undefined : value
        )
      );
    return !isDeepStrictEqual(plain(scraped), plain(stored));
  };

  private static findNewUnits = (
    scraped: Record<string, ScrapedUnit>,
    gone: { name: string }[]
  ) => {
    const isOld = (code: string) =>
      !scraped[code.trim().toUpperCase()]?.new_code;
    const oldNames = new Set(
      [
        ...Object.entries(scraped)
          .filter(([code]) => isOld(code))
          .map(([, { title }]) => title),
        ...gone.map(({ name }) => name),
      ].map(plainName)
    );
    return new Set(
      Object.entries(scraped)
        .filter(
          ([code, { title, offerings, requisites }]) =>
            !isOld(code) &&
            offerings !== null &&
            !requisites?.prohibitions.some(isOld) &&
            !oldNames.has(plainName(title))
        )
        .map(([code]) => code.toLowerCase())
    );
  };

  private static findTakeovers = (
    scraped: Record<string, ScrapedUnit>,
    gone: { unitCode: string; name: string }[]
  ) => {
    const units = Object.entries(scraped).map(([code, unit]) => ({
      ...unit,
      code: plainCode(code),
      name: plainName(unit.title),
      excludes: (unit.requisites?.prohibitions ?? []).map(plainCode),
    }));
    const left = gone.map(({ unitCode, name }) => ({
      code: unitCode,
      name: plainName(name),
    }));
    const acceptedAlike = units
      .flatMap(({ requisites }) => requisites?.prerequisites ?? [])
      .filter(({ NumReq }) => NumReq === 1)
      .map((group) => group.units.map(plainCode));

    const isLinked = (
      unit: (typeof units)[number],
      older: (typeof left)[number]
    ) => unit.name === older.name || unit.excludes.includes(older.code);
    const isProven = (
      unit: (typeof units)[number],
      older: (typeof left)[number]
    ) =>
      (unit.name === older.name &&
        (unit.excludes.includes(older.code) ||
          isSimilarCode(unit.code, older.code))) ||
      acceptedAlike.some(
        (codes) => codes.includes(unit.code) && codes.includes(older.code)
      );

    const takeovers = new Map<string, { year?: number; from: string[] }>();
    for (const unit of units) {
      if (!unit.new_code || !unit.offerings) continue;
      if (units.some((other) => !other.new_code && isLinked(unit, other))) {
        continue;
      }
      const from = left
        .filter((other) => isLinked(unit, other) && isProven(unit, other))
        .map(({ code }) => code)
        .sort();
      if (from.length) {
        takeovers.set(unit.code, { year: unit.handbook_year, from });
      }
    }
    return takeovers;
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
    const inHandbook = new Map(units.map(({ code, unit }) => [code, unit]));

    const existing = await Unit.find(
      {},
      'unitCode discontinued tookOver name level creditPoints school academicOrg scaBand offerings requisites assessments classes elective conditions'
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
    const newUnits = this.findNewUnits(scraped, gone);
    const takeovers = this.findTakeovers(scraped, gone);
    for (const { unitCode, tookOver } of existing) {
      if (!tookOver || inHandbook.get(unitCode)?.new_code) continue;
      if (tookOver.from.some((code) => inHandbook.has(code))) continue;
      takeovers.set(unitCode, tookOver);
    }
    const isKnown = (code: string) => known.has(code) || inHandbook.has(code);
    const leadsTo = new Map<string, string[]>();
    for (const { code, unit } of units) {
      for (const prerequisite of prerequisitesOf(unit)) {
        leadsTo.set(prerequisite, [...(leadsTo.get(prerequisite) ?? []), code]);
      }
    }
    const linksOf = (unitCode: string) => ({
      leadsTo: leadsTo.get(unitCode) ?? [],
      tookOver: takeovers.get(unitCode) ?? null,
      replacedBy: [...takeovers]
        .filter(([, { from }]) => from.includes(unitCode))
        .map(([code]) => code),
    });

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
                knownPrerequisites: prerequisitesOf(unit).filter(isKnown),
                newIn: newUnits.has(code) ? unit.handbook_year : null,
                ...linksOf(code),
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
              newIn: null,
              ...linksOf(unitCode),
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
    const changed = (...fields: (keyof ScrapedUnit)[]) =>
      Object.keys(after).filter(
        (code) =>
          code in before &&
          fields.some(
            (field) =>
              JSON.stringify(before[code][field]) !==
              JSON.stringify(after[code][field])
          )
      );
    const title = (scrape: Record<string, ScrapedUnit>, code: string) =>
      scrape[code].title.trim();
    const renamed = changed('title').filter(
      (code) => title(before, code) !== title(after, code)
    );

    const takeovers = this.findTakeovers(
      after,
      gone.map((code) => ({
        unitCode: plainCode(code),
        name: before[code].title,
      }))
    );
    const named = (scrape: Record<string, ScrapedUnit>, unitCode: string) => {
      const code = unitCode.toUpperCase();
      return `${code} ${title(scrape, code)}`;
    };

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
      `| Assessments changed | ${changed('assessments').length} |`,
      `| Classes changed | ${changed('classes').length} |`,
      `| Electives changed | ${changed('elective', 'conditions').length} |`,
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
        'Units that took over from an older one',
        [...takeovers].map(
          ([code, { from }]) =>
            `${named(after, code)} took over from ${from
              .map((other) => named(before, other))
              .join(' and ')}`
        )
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
