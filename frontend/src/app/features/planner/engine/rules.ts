import {
  Catalogue,
  countsTowards,
  ELECTIVE,
  Group,
  Unit,
  unitsFor,
} from './catalogue';
import { LoadTerm, Slot } from './periods';

/**
 * Checks a plan against the handbook's unit rules. The solver builds its
 * constraints from the same functions, so the two cannot disagree on what a
 * rule means.
 */

export interface Placement {
  code: string;
  slot: Slot;
}

export interface Settings {
  /** Campuses the student can study at. Empty means any. */
  campuses: readonly string[];
  /** The most credit points in a semester */
  limit: number;
}

export interface Plan extends Settings {
  /** Units already passed. Their own rules are not checked. */
  done: readonly string[];
  placements: readonly Placement[];
}

/**
 * `error` breaks a rule. `check` is where the data cannot decide, so the
 * student has to read the handbook.
 */
export type Level = 'error' | 'check';

export type Issue = { code: string; rule: string; level: Level } & (
  | { kind: 'gone' }
  | { kind: 'unknown' }
  | { kind: 'permission' }
  /** The handbook has rules that are only text */
  | { kind: 'written' }
  /** The handbook lists no offering at all */
  | { kind: 'unoffered' }
  | { kind: 'period'; periods: string[] }
  | { kind: 'campus'; campuses: string[] }
  | {
      kind: 'prerequisite' | 'corequisite';
      group: Group;
      /** How many more units it takes */
      short: number;
      /** Units in the plan that count, but come too late */
      late: string[];
      why?: 'overlap' | 'unclear' | 'gone' | 'loosened';
    }
  | { kind: 'prohibition'; other: string }
  | { kind: 'credit'; need: number; have: number }
);

export interface Load {
  year: number;
  term: LoadTerm;
  credits: number;
  level?: Level;
}

export interface Report {
  /** Issues by index in `placements` */
  issues: Issue[][];
  loads: Load[];
  errors: number;
  checks: number;
}

/** Monash's standard full-time semester. More needs the faculty's approval. */
export const STANDARD_LOAD = 24;

/**
 * Semester 1's exams overlap the first week of winter, and semester 2's the
 * first weeks of summer A. An overlap this short is not called too late, it is
 * left for the student to check.
 */
const SAME_BREAK_DAYS = 21;

/** Where slot `a` sits relative to slot `b` */
export type Relation = 'before' | 'nearly' | 'with' | 'during' | 'after';

export const relationOf = (a: Slot, b: Slot): Relation => {
  if (a.end <= b.start) return 'before';
  if (a.start >= b.end) return 'after';
  if (a.start < b.start && a.end - b.start <= SAME_BREAK_DAYS) return 'nearly';
  return a.start <= b.start ? 'with' : 'during';
};

/**
 * What a unit at `relation` to `unit` adds to one of its groups: `sure` counts
 * for certain, `maybe` is the most it could count. `maybe` >= `sure`.
 */
export const groupCredit = (
  kind: 'prerequisite' | 'corequisite',
  unit: Unit,
  group: Group,
  other: Unit,
  relation: Relation
): { sure: number; maybe: number } => {
  if (!countsTowards(other.code, group)) return { sure: 0, maybe: 0 };
  const sure = 1;
  // "2 of ATS1…" comes from "12 credit points of level 1 Arts units", so a 12
  // credit point unit may count twice there
  const maybe = group.codes.has(other.code)
    ? 1
    : Math.max(1, Math.floor(other.creditPoints / 6));

  if (relation === 'before') return { sure, maybe };
  if (relation === 'after') return { sure: 0, maybe: 0 };
  if (kind === 'corequisite')
    return { sure: relation === 'during' ? 0 : sure, maybe };
  if (relation === 'nearly') return { sure: 0, maybe };
  // Some units list the same unit as prerequisite and corequisite
  const alsoCorequisite = unit.corequisites.some((corequisite) =>
    corequisite.codes.has(other.code)
  );
  return { sure: 0, maybe: relation === 'with' && alsoCorequisite ? maybe : 0 };
};

/** The credit points a unit at `relation` adds to a "passed so far" total */
export const creditBefore = (unit: Unit, relation: Relation) => ({
  sure: relation === 'before' ? unit.creditPoints : 0,
  // The data does not say whether a unit counts passed or enrolled credit
  maybe: relation === 'after' || relation === 'during' ? 0 : unit.creditPoints,
});

/**
 * Why a group can never be more than a "check": part of it is unreadable, or
 * it needs units that have left the handbook. The faculty has to say what
 * replaces those.
 */
export const undecidable = (
  group: Group,
  catalogue: Catalogue,
  done: ReadonlySet<string>
): 'unclear' | 'gone' | undefined => {
  if (group.unclear) return 'unclear';
  const current = unitsFor(group, catalogue);
  const codes = new Set(current.map((unit) => unit.code));
  let reachable = current.length;
  for (const code of done)
    if (!codes.has(code) && countsTowards(code, group)) reachable++;
  return reachable < group.need ? 'gone' : undefined;
};

/** What the unit's offerings say about taking it in `slot` */
export const offeringIssue = (
  unit: Unit,
  slot: Slot,
  campuses: readonly string[],
  handbookYear: number
): Issue | undefined => {
  const { code } = unit;
  if (code === ELECTIVE) return undefined;
  const rule = `offered:${code}`;
  if (unit.gone) return { code, rule, level: 'error', kind: 'gone' };
  if (!unit.offerings.size)
    return {
      code,
      rule,
      level: slot.year === handbookYear ? 'error' : 'check',
      kind: 'unoffered',
    };
  const places = unit.offerings.get(slot.period.id);
  if (!places)
    return {
      code,
      rule,
      level: 'error',
      kind: 'period',
      periods: [...unit.offerings.keys()],
    };
  if (campuses.length && !places.some((place) => campuses.includes(place)))
    return {
      code,
      rule: `campus:${code}`,
      level: 'error',
      kind: 'campus',
      campuses: [...places],
    };
  return undefined;
};

/** One rule per pair, whichever of the two units lists the other */
export const prohibitionRule = (a: string, b: string) =>
  a < b ? `not:${a}:${b}` : `not:${b}:${a}`;

/** How the unit's credit points spread over the terms its slot runs in */
export const loadShares = (unit: Unit, slot: Slot) =>
  slot.period.load.map(({ term, offset }) => ({
    year: slot.year + offset,
    term,
    credits: unit.creditPoints / slot.period.load.length,
  }));

/** The unit, or a stand-in for one the catalogue has never heard of */
export const findUnit = (code: string, catalogue: Catalogue): Unit =>
  catalogue.units.get(code) ?? {
    code,
    name: '',
    creditPoints: 0,
    offerings: new Map(),
    prerequisites: [],
    corequisites: [],
    prohibitions: new Set(),
    cpRequired: 0,
    permission: false,
    written: false,
    gone: true,
  };

/** `only` leaves out the issues of all placements but that one */
export const checkPlan = (
  plan: Plan,
  catalogue: Catalogue,
  only?: number
): Report => {
  const find = (code: string) => findUnit(code, catalogue);
  const placed = plan.placements.map(({ code, slot }) => ({
    unit: find(code),
    slot,
  }));
  const done = plan.done.map(find);
  const doneCodes = new Set(plan.done);
  // A unit missing from the catalogue has unknown credit points
  const creditUnknown = [...done, ...placed.map(({ unit }) => unit)].some(
    (unit) => !catalogue.units.has(unit.code)
  );

  const issues = placed.map(({ unit, slot }, index): Issue[] => {
    const { code } = unit;
    if (only !== undefined && only !== index) return [];
    if (!catalogue.units.has(code))
      return [
        { code, rule: `offered:${code}`, level: 'check', kind: 'unknown' },
      ];

    const found: Issue[] = [];
    const others = [
      ...done.map((other) => ({ other, relation: 'before' as Relation })),
      ...placed
        .filter((_, i) => i !== index)
        .map(({ unit: other, slot: otherSlot }) => ({
          other,
          relation: relationOf(otherSlot, slot),
        })),
    ];

    const offering = offeringIssue(unit, slot, plan.campuses, catalogue.year);
    if (offering) found.push(offering);

    for (const kind of ['prerequisite', 'corequisite'] as const) {
      const groups =
        kind === 'prerequisite' ? unit.prerequisites : unit.corequisites;
      groups.forEach((group, g) => {
        let sure = 0;
        let maybe = 0;
        const late: string[] = [];
        for (const { other, relation } of others) {
          const credit = groupCredit(kind, unit, group, other, relation);
          sure += credit.sure;
          maybe += credit.maybe;
          if (!credit.sure && countsTowards(other.code, group))
            late.push(other.code);
        }
        const met = sure >= group.need;
        if (met && !group.loosened) return;
        const why = met
          ? 'loosened'
          : (undecidable(group, catalogue, doneCodes) ??
            (maybe >= group.need ? 'overlap' : undefined));
        found.push({
          code,
          rule: `${kind}:${code}:${g}`,
          level: why ? 'check' : 'error',
          kind,
          group,
          short: Math.max(0, group.need - sure),
          late,
          why,
        });
      });
    }

    if (unit.cpRequired) {
      let sure = 0;
      let maybe = 0;
      for (const { other, relation } of others) {
        const credit = creditBefore(other, relation);
        sure += credit.sure;
        maybe += credit.maybe;
      }
      if (sure < unit.cpRequired)
        found.push({
          code,
          rule: `credit:${code}`,
          level: maybe >= unit.cpRequired || creditUnknown ? 'check' : 'error',
          kind: 'credit',
          need: unit.cpRequired,
          have: sure,
        });
    }

    for (const { other, relation } of others) {
      const lists = unit.prohibitions.has(other.code);
      const listed = other.prohibitions.has(code);
      if (!lists && !listed) continue;
      // The unit taken later is the one that cannot be enrolled in
      const clash =
        relation === 'before'
          ? lists
          : relation === 'after'
            ? listed
            : lists || listed;
      found.push({
        code,
        rule: prohibitionRule(code, other.code),
        level: clash ? 'error' : 'check',
        kind: 'prohibition',
        other: other.code,
      });
    }

    if (unit.permission)
      found.push({
        code,
        rule: `permission:${code}`,
        level: 'check',
        kind: 'permission',
      });

    if (unit.written)
      found.push({
        code,
        rule: `written:${code}`,
        level: 'check',
        kind: 'written',
      });

    return found;
  });

  const loads = new Map<string, Load & { capped: number }>();
  for (const { unit, slot } of placed)
    for (const { year, term, credits } of loadShares(unit, slot)) {
      const key = `${year}:${term}`;
      const load = loads.get(key) ?? { year, term, credits: 0, capped: 0 };
      load.credits += credits;
      // A unit bigger than the limit is allowed on its own
      load.capped += Math.min(credits, plan.limit);
      loads.set(key, load);
    }

  const report: Report = { issues, loads: [], errors: 0, checks: 0 };
  for (const { capped, ...load } of loads.values()) {
    if (capped > plan.limit) load.level = 'error';
    else if (load.credits > Math.min(plan.limit, STANDARD_LOAD))
      load.level = 'check';
    report.loads.push(load);
  }
  // Both units of a prohibited pair show the rule, but it is one problem
  const count = (level: Level) =>
    new Set(
      issues
        .flat()
        .filter((issue) => issue.level === level)
        .map(({ rule }) => rule)
    ).size + report.loads.filter((load) => load.level === level).length;
  report.errors = count('error');
  report.checks = count('check');
  return report;
};
