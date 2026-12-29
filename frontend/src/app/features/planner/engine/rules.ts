import {
  Catalogue,
  countsTowards,
  ELECTIVE,
  Group,
  Unit,
  unitsFor,
} from './catalogue';
import { LoadTerm, Slot } from './periods';

export interface Placement {
  code: string;
  slot: Slot;
}

export interface Settings {
  campuses: readonly string[];
  limit: number;
}

export interface Plan extends Settings {
  done: readonly string[];
  placements: readonly Placement[];
}

export type Level = 'error' | 'check';

export type Issue = { code: string; rule: string; level: Level } & (
  | { kind: 'gone' }
  | { kind: 'unknown' }
  | { kind: 'permission' }
  | { kind: 'unoffered' }
  | { kind: 'period'; periods: string[] }
  | { kind: 'campus'; campuses: string[] }
  | {
      kind: 'prerequisite' | 'corequisite';
      group: Group;
      short: number;
      late: string[];
      why?: 'overlap' | 'unclear' | 'gone';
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
  issues: Issue[][];
  loads: Load[];
  errors: number;
  checks: number;
}

export const STANDARD_LOAD = 24;

const SAME_BREAK_DAYS = 21;

export type Relation = 'before' | 'nearly' | 'with' | 'during' | 'after';

export const relationOf = (a: Slot, b: Slot): Relation => {
  if (a.end <= b.start) return 'before';
  if (a.start >= b.end) return 'after';
  if (a.start < b.start && a.end - b.start <= SAME_BREAK_DAYS) return 'nearly';
  return a.start <= b.start ? 'with' : 'during';
};

export const groupCredit = (
  kind: 'prerequisite' | 'corequisite',
  unit: Unit,
  group: Group,
  other: Unit,
  relation: Relation
): { sure: number; maybe: number } => {
  if (!countsTowards(other.code, group)) return { sure: 0, maybe: 0 };
  const sure = 1;
  const maybe = group.codes.has(other.code)
    ? 1
    : Math.max(1, Math.floor(other.creditPoints / 6));

  if (relation === 'before') return { sure, maybe };
  if (relation === 'after') return { sure: 0, maybe: 0 };
  if (kind === 'corequisite')
    return { sure: relation === 'during' ? 0 : sure, maybe };
  if (relation === 'nearly') return { sure: 0, maybe };
  const alsoCorequisite = unit.corequisites.some((corequisite) =>
    corequisite.codes.has(other.code)
  );
  return { sure: 0, maybe: relation === 'with' && alsoCorequisite ? maybe : 0 };
};

export const creditBefore = (unit: Unit, relation: Relation) => ({
  sure: relation === 'before' ? unit.creditPoints : 0,
  maybe: relation === 'after' || relation === 'during' ? 0 : unit.creditPoints,
});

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

export const prohibitionRule = (a: string, b: string) =>
  a < b ? `not:${a}:${b}` : `not:${b}:${a}`;

export const loadShares = (unit: Unit, slot: Slot) =>
  slot.period.load.map(({ term, offset }) => ({
    year: slot.year + offset,
    term,
    credits: unit.creditPoints / slot.period.load.length,
  }));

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
    gone: true,
  };

export const checkPlan = (plan: Plan, catalogue: Catalogue): Report => {
  const find = (code: string) => findUnit(code, catalogue);
  const placed = plan.placements.map(({ code, slot }) => ({
    unit: find(code),
    slot,
  }));
  const done = plan.done.map(find);
  const doneCodes = new Set(plan.done);
  const creditUnknown = [...done, ...placed.map(({ unit }) => unit)].some(
    (unit) => !catalogue.units.has(unit.code)
  );

  const issues = placed.map(({ unit, slot }, index): Issue[] => {
    const { code } = unit;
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
        if (sure >= group.need) return;
        const why =
          undecidable(group, catalogue, doneCodes) ??
          (maybe >= group.need ? 'overlap' : undefined);
        found.push({
          code,
          rule: `${kind}:${code}:${g}`,
          level: why ? 'check' : 'error',
          kind,
          group,
          short: group.need - sure,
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

    return found;
  });

  const loads = new Map<string, Load & { capped: number }>();
  for (const { unit, slot } of placed)
    for (const { year, term, credits } of loadShares(unit, slot)) {
      const key = `${year}:${term}`;
      const load = loads.get(key) ?? { year, term, credits: 0, capped: 0 };
      load.credits += credits;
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
