import { countsTowards, ELECTIVE, unitsFor } from './catalogue';
import { Catalogue, Group, Unit } from './catalogue.types';
import { itemsOf, MAIN_PERIODS, slotsOf, swapUnit } from './edit';
import { byTime } from './periods';
import { Slot } from './periods.types';
import {
  checkPlan,
  findUnit,
  loadShares,
  offeringIssue,
  STANDARD_LOAD,
} from './rules';
import { Issue } from './rules.types';
import { SavedPlan } from './share.types';

const LISTED_CODE = /\b([A-Z]{3})\s?(\d{4})\b/g;

export const codesIn = (text: string) => [
  ...new Set(
    [...text.toUpperCase().matchAll(LISTED_CODE)].map(
      ([, area, number]) => area + number
    )
  ),
];

const normalise = (text: string) =>
  text
    .trim()
    .toUpperCase()
    .replace(/^([A-Z]{3})\s+(?=\d)/, '$1');

export const matcher = (text: string) => {
  const code = normalise(text);
  const words = code.split(/\s+/);
  return (unit: Unit): 'code' | 'name' | undefined => {
    if (unit.code.startsWith(code)) return 'code';
    const name = unit.name.toUpperCase();
    return words.every((word) => name.includes(word)) ? 'name' : undefined;
  };
};

const areaOf = (code: string) => code.slice(0, 3);

const oldUnitsOf = new WeakMap<Catalogue, Unit[]>();

const oldUnits = (catalogue: Catalogue) => {
  let old = oldUnitsOf.get(catalogue);
  if (!old) {
    const codes = new Set<string>();
    for (const unit of catalogue.units.values()) {
      for (const group of [...unit.prerequisites, ...unit.corequisites])
        for (const code of group.codes) codes.add(code);
      for (const code of unit.prohibitions) codes.add(code);
    }
    old = [...codes]
      .filter((code) => !catalogue.units.has(code))
      .sort()
      .map((code) => findUnit(code, catalogue));
    oldUnitsOf.set(catalogue, old);
  }
  return old;
};

export const searchUnits = (
  text: string,
  catalogue: Catalogue,
  max: number
): Unit[] => {
  const matches = matcher(text);
  const found: Record<'code' | 'name' | 'old', Unit[]> = {
    code: [],
    name: [],
    old: [],
  };
  for (const unit of [...catalogue.units.values(), ...oldUnits(catalogue)]) {
    if (unit.code === ELECTIVE) continue;
    const match = matches(unit);
    if (match) found[unit.gone ? 'old' : match].push(unit);
  }
  const units = [...found.code, ...found.name, ...found.old];
  const [code] = codesIn(text);
  if (!units.length && code === normalise(text))
    return [findUnit(code, catalogue)];
  return units.slice(0, max);
};

export const unitsIn = (text: string, catalogue: Catalogue): string[] => {
  const known = new Set(
    [...catalogue.units.values(), ...oldUnits(catalogue)].map(
      ({ code }) => code
    )
  );
  const areas = new Set([...known].map(areaOf));
  const upper = text.toUpperCase();
  const onlyCodes = !/[A-Z0-9]/.test(upper.replace(LISTED_CODE, ''));
  return codesIn(text).filter(
    (code) =>
      known.has(code) ||
      (areas.has(areaOf(code)) && (onlyCodes || upper.includes(code)))
  );
};

export type Reason =
  | { code: string; group: Group }
  | { code: string; credit: number };

export const reasonFor = (
  plan: SavedPlan,
  index: number,
  catalogue: Catalogue
): Reason | undefined => {
  const { code, slot } = plan.placements[index];
  const others = [
    ...plan.placements
      .filter((_, i) => i !== index)
      .sort((a, b) => byTime(a.slot, b.slot)),
    ...plan.waiting.map((other) => ({ code: other, slot: undefined })),
  ];
  const have = [...plan.done, ...others.map((other) => other.code)];
  let spare: Reason | undefined;
  for (const other of others) {
    const unit = catalogue.units.get(other.code);
    if (!unit) continue;
    if (code === ELECTIVE) {
      const later = !other.slot || other.slot.start >= slot.end;
      if (unit.cpRequired && later)
        return { code: unit.code, credit: unit.cpRequired };
      continue;
    }
    for (const group of [...unit.prerequisites, ...unit.corequisites]) {
      if (!countsTowards(code, group)) continue;
      const reason = { code: unit.code, group };
      const without = have.filter((known) => countsTowards(known, group));
      if (without.length < group.need) return reason;
      spare ??= reason;
    }
  }
  return spare;
};

export interface Fit {
  unit: Unit;
  issues: Issue[];
  heavy: boolean;
}

export const breaks = ({ issues, heavy }: Fit) =>
  heavy || issues.some(({ level }) => level === 'error');

const fitter = (plan: SavedPlan, slot: Slot, catalogue: Catalogue) => {
  const index = plan.placements.length;
  return (unit: Unit): Fit => {
    const { issues, loads } = checkPlan(
      {
        ...plan,
        placements: [...plan.placements, { code: unit.code, slot }],
      },
      catalogue,
      index
    );
    const shares = loadShares(unit, slot);
    return {
      unit,
      issues: [...issues[index]].sort(
        (a, b) => Number(b.level === 'error') - Number(a.level === 'error')
      ),
      heavy: loads.some(
        ({ level, year, term }) =>
          level === 'error' &&
          shares.some(
            (share) =>
              share.credits > 0 && share.year === year && share.term === term
          )
      ),
    };
  };
};

export const fitOf = (
  plan: SavedPlan,
  code: string,
  slot: Slot,
  catalogue: Catalogue
) => fitter(plan, slot, catalogue)(findUnit(code, catalogue));

const score = ({ rating = 0, reviews = 0 }: Unit) =>
  (rating * reviews + 3 * 5) / (reviews + 5);

const levelOf = (code: string) => Number(code[3]);

const isPostgraduate = (code: string) => levelOf(code) >= 5;

const levelIn = (plan: SavedPlan, slot: Slot, catalogue: Catalogue) => {
  const passed = plan.done.reduce(
    (total, code) => total + creditOf(code, catalogue),
    0
  );
  const years = passed / 48 + slot.year - plan.startYear;
  return Math.min(4, 1 + Math.floor(years));
};

export const unitsFitting = (
  plan: SavedPlan,
  slot: Slot,
  catalogue: Catalogue
): Fit[] => {
  const waiting = new Set(plan.waiting);
  const planned = new Set([
    ...plan.done,
    ...plan.placements.map(({ code }) => code),
  ]);
  const areas = new Map<string, number>();
  for (const code of [...planned, ...waiting])
    areas.set(areaOf(code), (areas.get(areaOf(code)) ?? 0) + 1);
  const fitOfUnit = fitter(plan, slot, catalogue);
  const areaSize = ({ unit }: Fit) => areas.get(areaOf(unit.code)) ?? 0;
  const level = levelIn(plan, slot, catalogue);
  const levelsOff = ({ unit: { code } }: Fit) =>
    isPostgraduate(code) ? 0 : Math.abs(levelOf(code) - level);
  return [...catalogue.units.values()]
    .filter(
      (unit) =>
        unit.code !== ELECTIVE &&
        !planned.has(unit.code) &&
        offeringIssue(unit, slot, plan.campuses, catalogue.year)?.level !==
          'error'
    )
    .map(fitOfUnit)
    .filter((fit) => !breaks(fit))
    .sort(
      (a, b) =>
        Number(waiting.has(b.unit.code)) - Number(waiting.has(a.unit.code)) ||
        Number(areaSize(b) > 0) - Number(areaSize(a) > 0) ||
        levelsOff(a) - levelsOff(b) ||
        areaSize(b) - areaSize(a) ||
        Number(a.issues.length > 0) - Number(b.issues.length > 0) ||
        score(b.unit) - score(a.unit) ||
        (a.unit.code < b.unit.code ? -1 : 1)
    );
};

export const suggestionsIn = (fits: Fit[], plan: SavedPlan): Fit[] => {
  const postgraduate = itemsOf(plan).some(({ code }) => isPostgraduate(code));
  const shown = new Set<string>();
  const barred = new Set<string>();
  return fits.filter(({ unit: { code, prohibitions } }) => {
    if (isPostgraduate(code) && !postgraduate) return false;
    if (barred.has(code) || [...prohibitions].some((other) => shown.has(other)))
      return false;
    shown.add(code);
    for (const other of prohibitions) barred.add(other);
    return true;
  });
};

export interface Swap extends Fit {
  slot?: Slot;
}

const standInFor = (plan: SavedPlan, index: number, catalogue: Catalogue) => {
  const { code } = plan.placements[index];
  const others = [
    ...plan.waiting,
    ...plan.placements.filter((_, i) => i !== index).map((other) => other.code),
  ];
  const have = [...plan.done, ...others];
  const depending = others.flatMap((other) => {
    const unit = catalogue.units.get(other);
    return [
      ...(unit?.prerequisites ?? []),
      ...(unit?.corequisites ?? []),
    ].filter(
      (group) =>
        countsTowards(code, group) &&
        have.filter((known) => countsTowards(known, group)).length < group.need
    );
  });
  return (other: string) =>
    depending.every((group) => countsTowards(other, group));
};

export const swapsFor = (
  plan: SavedPlan,
  index: number,
  catalogue: Catalogue
): { reason: Reason & { group: Group }; swaps: Swap[] } | undefined => {
  const reason = reasonFor(plan, index, catalogue);
  if (!reason || !('group' in reason)) return undefined;
  const here = plan.placements[index].slot;
  const planned = new Set(itemsOf(plan).map((item) => item.code));
  const without = {
    ...plan,
    placements: plan.placements.filter((_, i) => i !== index),
  };
  const fitHere = fitter(without, here, catalogue);
  const standsIn = standInFor(plan, index, catalogue);
  const { errors } = checkPlan(plan, catalogue);
  const swaps = unitsFor(reason.group, catalogue)
    .filter(
      (unit) =>
        !planned.has(unit.code) &&
        standsIn(unit.code) &&
        [...unit.offerings.values()].some(
          (places) =>
            !plan.campuses.length ||
            places.some((place) => plan.campuses.includes(place))
        )
    )
    .map((unit): Swap => {
      const fit = fitHere(unit);
      const placements = plan.placements.map((placement, i) =>
        i === index ? { code: unit.code, slot: here } : placement
      );
      return fit.issues.some(({ level }) => level === 'error') ||
        checkPlan({ ...plan, placements }, catalogue).errors > errors
        ? fit
        : { ...fit, slot: here };
    })
    .sort(
      (a, b) =>
        Number(!a.slot) - Number(!b.slot) ||
        a.issues.length - b.issues.length ||
        score(b.unit) - score(a.unit) ||
        (a.unit.code < b.unit.code ? -1 : 1)
    );
  return { reason: { code: reason.code, group: reason.group }, swaps };
};

export const slotForSwap = (
  plan: SavedPlan,
  index: number,
  code: string,
  catalogue: Catalogue
): Slot | undefined => {
  const placement = plan.placements[index];
  const item = { code: placement.code, place: placement.slot.key, index };
  const { errors } = checkPlan(plan, catalogue);
  const others = slotsOf(plan).filter((slot) => slot !== placement.slot);
  return [placement.slot, ...others].find(
    (slot) =>
      checkPlan(swapUnit(plan, item, code, slot), catalogue).errors <= errors
  );
};

export const creditOf = (code: string, catalogue: Catalogue) =>
  catalogue.units.get(code)?.creditPoints ?? 6;

export const progressOf = (plan: SavedPlan, catalogue: Catalogue) => {
  const sum = (codes: string[]) =>
    codes.reduce((total, code) => total + creditOf(code, catalogue), 0);
  const credits = sum(plan.done) + sum(plan.placements.map(({ code }) => code));
  const finish = plan.placements
    .map(({ slot }) => slot)
    .reduce<
      Slot | undefined
    >((last, slot) => (!last || slot.end > last.end ? slot : last), undefined);
  const { loads } = checkPlan(plan, catalogue, -1);
  const room = slotsOf(plan)
    .filter(
      ({ period, end }) =>
        MAIN_PERIODS.includes(period.id) && finish && end <= finish.end
    )
    .reduce(
      (total, slot) =>
        total +
        Math.max(
          0,
          freePlaces(plan, loads, slot.year, slot.period.load[0].term) -
            unknownIn(plan, slot, catalogue)
        ),
      0
    );
  const missing = Math.max(0, Math.ceil((plan.total - credits) / 6));
  return {
    passed: plan.done.length,
    planned: plan.placements.length,
    waiting: plan.waiting.length,
    credits,
    finish,
    gaps: Math.min(room, missing),
    missing: missing - Math.min(room, missing),
  };
};

export const unknownIn = (plan: SavedPlan, slot: Slot, catalogue: Catalogue) =>
  plan.placements.filter(
    (placement) =>
      placement.slot === slot && !catalogue.units.has(placement.code)
  ).length;

export const freePlaces = (
  { limit }: { limit: number },
  loads: ReturnType<typeof checkPlan>['loads'],
  year: number,
  term: string,
  most = STANDARD_LOAD
) => {
  const load = loads.find((item) => item.year === year && item.term === term);
  return Math.max(
    0,
    Math.floor((Math.min(limit, most) - (load?.credits ?? 0)) / 6)
  );
};
