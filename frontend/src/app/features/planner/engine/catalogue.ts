import { periodByName } from './periods';

/** The reply of GET /units/planner. Empty fields are left out. */
export interface CatalogueResponse {
  year?: number;
  units: {
    code: string;
    name: string;
    creditPoints: number;
    offerings?: Record<string, string[]>;
    prerequisites?: GroupResponse[];
    corequisites?: GroupResponse[];
    prohibitions?: string[];
    cpRequired?: number;
    permission?: true;
    written?: true;
    discontinued?: true;
    /** Average of the students' ratings, left out when nobody has rated it */
    rating?: number;
    reviews?: number;
  }[];
}

interface GroupResponse {
  need: number;
  units: string[];
  loosened?: true;
}

/** "Pass `need` of these units" */
export interface Group {
  /** The unit that has the rule. It never counts towards it. */
  owner: string;
  need: number;
  codes: ReadonlySet<string>;
  /** "ATS1…" in the data means any level 1 ATS unit, kept here as "ATS1" */
  prefixes: readonly string[];
  /** Part of the group could not be read, so it cannot be ruled out */
  unclear: boolean;
  /** The handbook asks for more than this, so meeting it may not be enough */
  loosened: boolean;
}

export interface Unit {
  code: string;
  name: string;
  creditPoints: number;
  /** Campuses by period id. Empty when the handbook lists no offering. */
  offerings: ReadonlyMap<string, readonly string[]>;
  prerequisites: readonly Group[];
  corequisites: readonly Group[];
  prohibitions: ReadonlySet<string>;
  cpRequired: number;
  permission: boolean;
  /** The handbook has rules for it that are only text */
  written: boolean;
  /** No longer in the handbook */
  gone: boolean;
  /** Out of 5, with the number of reviews. Both left out without reviews. */
  rating?: number;
  reviews?: number;
}

export interface Catalogue {
  /** The handbook year, the only one whose offerings are known */
  year: number;
  units: ReadonlyMap<string, Unit>;
  campuses: readonly string[];
}

/** Stands for any 6 credit points without rules of their own */
export const ELECTIVE = 'ELECTIVE';

const ELECTIVE_UNIT: Unit = {
  code: ELECTIVE,
  name: 'Elective',
  creditPoints: 6,
  offerings: new Map(),
  prerequisites: [],
  corequisites: [],
  prohibitions: new Set(),
  cpRequired: 0,
  permission: false,
  written: false,
  gone: false,
};

const UNIT_CODE = /^[A-Z]{3}\d{4}$/;
const CODE_PREFIX = /^[A-Z]{3}\d{0,3}$/;

/** The unit code at the start of handbook text, which can carry stray tabs. */
const readCode = (text: string) => {
  const code = text.replace(/…/g, '').trim().toUpperCase();
  return UNIT_CODE.test(code) ? code : undefined;
};

const readGroup = (
  { need, units, loosened }: GroupResponse,
  owner: string
): Group => {
  const codes = new Set<string>();
  const prefixes = new Set<string>();
  let unclear = false;
  for (const text of units) {
    const code = readCode(text);
    const prefix = text.replace(/…/g, '').trim();
    if (code) codes.add(code);
    else if (CODE_PREFIX.test(prefix)) prefixes.add(prefix);
    else unclear = true;
  }
  // One unit lists itself as its corequisite
  const own = codes.delete(owner) ? 1 : 0;
  return {
    owner,
    need: need - own,
    codes,
    prefixes: [...prefixes],
    unclear,
    loosened: !!loosened,
  };
};

export const readCatalogue = (
  response: CatalogueResponse,
  fallbackYear = new Date().getFullYear()
): Catalogue => {
  const campuses = new Set<string>();
  const units = new Map<string, Unit>([[ELECTIVE, ELECTIVE_UNIT]]);

  for (const raw of response.units) {
    const offerings = new Map<string, string[]>();
    for (const [name, places] of Object.entries(raw.offerings ?? {})) {
      const period = periodByName(name);
      if (!period) continue;
      const known = offerings.get(period.id) ?? [];
      offerings.set(period.id, [...new Set([...known, ...places])]);
      for (const place of places) campuses.add(place);
    }
    units.set(raw.code, {
      code: raw.code,
      name: raw.name,
      creditPoints: raw.creditPoints,
      offerings,
      prerequisites: (raw.prerequisites ?? [])
        .map((group) => readGroup(group, raw.code))
        .filter((group) => group.need > 0),
      corequisites: (raw.corequisites ?? [])
        .map((group) => readGroup(group, raw.code))
        .filter((group) => group.need > 0),
      prohibitions: new Set(
        (raw.prohibitions ?? [])
          .map(readCode)
          .filter((code): code is string => !!code && code !== raw.code)
      ),
      cpRequired: raw.cpRequired ?? 0,
      permission: !!raw.permission,
      written: !!raw.written,
      gone: !!raw.discontinued,
      rating: raw.rating,
      reviews: raw.reviews,
    });
  }

  return {
    year: response.year ?? fallbackYear,
    units,
    campuses: [...campuses].sort(),
  };
};

/** Whether passing `code` counts towards the group */
export const countsTowards = (code: string, group: Group) =>
  code !== group.owner &&
  (group.codes.has(code) ||
    group.prefixes.some((prefix) => code.startsWith(prefix)));

const unitsByGroup = new WeakMap<Group, readonly Unit[]>();

/** Every unit in the current handbook that counts towards the group */
export const unitsFor = (
  group: Group,
  catalogue: Catalogue
): readonly Unit[] => {
  const known = unitsByGroup.get(group);
  if (known) return known;
  const units: Unit[] = [];
  for (const code of group.codes) {
    const unit = catalogue.units.get(code);
    if (unit && !unit.gone) units.push(unit);
  }
  if (group.prefixes.length)
    for (const unit of catalogue.units.values())
      if (
        !unit.gone &&
        unit.code !== ELECTIVE &&
        !group.codes.has(unit.code) &&
        countsTowards(unit.code, group)
      )
        units.push(unit);
  unitsByGroup.set(group, units);
  return units;
};
