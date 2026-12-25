import type { ScrapedUnit } from '@domains/academics/units/unitSync.service';

// Imported by URL, because the frontend is outside this package's rootDir
const MENUS = new URL(
  '../../../frontend/src/app/features/units/enums.ts',
  import.meta.url
).href;

/**
 * The teaching periods and campuses that a handbook scrape has but the unit
 * list's filter menus lack. A unit with no other offering vanishes from the
 * list as soon as a student uses that filter.
 */
export const findMenuGaps = async (scrape: Record<string, ScrapedUnit>) => {
  const { SEMESTER_GROUPS, CAMPUSES } = (await import(
    /* @vite-ignore */ MENUS
  )) as {
    SEMESTER_GROUPS: { items: string[] }[];
    CAMPUSES: string[];
  };
  const offerings = Object.values(scrape).flatMap(
    (unit) => unit.offerings ?? []
  );
  const missing = (used: string[], menu: string[]) =>
    [...new Set(used)].filter((name) => !menu.includes(name)).sort();

  return [
    ...missing(
      offerings.map((offering) => offering.period),
      SEMESTER_GROUPS.flatMap((group) => group.items)
    ).map((name) => `Teaching period: ${name}`),
    ...missing(
      offerings.map((offering) => offering.location),
      CAMPUSES
    ).map((name) => `Campus: ${name}`),
  ];
};
