import {
  Catalogue,
  countsTowards,
  ELECTIVE,
  Group,
  Unit,
  unitsFor,
} from './catalogue';
import { minimise, not, PbSolver, Term } from './pb-solver';
import {
  byTime,
  isAfterMidYear,
  MAX_YEARS,
  periodById,
  Slot,
  slotOf,
  TERM_ORDER,
  termIndex,
} from './periods';
import {
  creditBefore,
  findUnit,
  groupCredit,
  loadShares,
  offeringIssue,
  Placement,
  prohibitionRule,
  relationOf,
  Settings,
  STANDARD_LOAD,
  undecidable,
} from './rules';

/**
 * Orders the wanted units into semesters, pulling in prerequisites and filling
 * credit point requirements with electives. The search is exact: a found plan
 * breaks no rule that checkPlan() calls an error, and `impossible` means that
 * every plan does. "Every plan" is any mix of the wanted units, whatever could
 * be a prerequisite or corequisite along the way, and 6 credit point electives
 * in the open periods.
 */

export interface Goal extends Settings {
  wanted: readonly string[];
  done: readonly string[];
  /** Placements that have to stay where they are */
  locked: readonly Placement[];
  startYear: number;
  years: number;
  /** Start in the middle of the first year */
  midYear: boolean;
  /** Period ids units go in. Others are used for units offered in none of them. */
  open: readonly string[];
}

export type AutoPlan =
  | {
      status: 'found';
      placements: Placement[];
      /** Nothing smaller, earlier and more even exists */
      proven: boolean;
    }
  | {
      status: 'impossible';
      /** Rule names, as in Issue.rule, plus `limit` and `lock:CODE` */
      conflict: string[];
      /** Whether no smaller set of rules conflicts as well */
      smallest: boolean;
    }
  | { status: 'timeout' };

/** Milliseconds for each part of the search */
export interface Budget {
  search: number;
  /** Before trying the nearest units only */
  patience: number;
  improve: number;
  explain: number;
}

export const DEFAULT_BUDGET: Budget = {
  search: 10000,
  patience: 400,
  improve: 1500,
  explain: 3000,
};

/** The slots each unit may go in */
export const slotsFor = (unit: Unit, goal: Goal): Slot[] => {
  const first = termIndex(goal.startYear, 'summerB');
  const last = termIndex(goal.startYear + goal.years, 'summerB');
  const slots = (periods: Iterable<string>) => {
    const found: Slot[] = [];
    for (const id of periods)
      for (let i = 0; i < goal.years; i++) {
        const slot = slotOf(goal.startYear + i, periodById(id)!);
        const inside = slot.period.load.every(({ term, offset }) => {
          const index = termIndex(slot.year + offset, term);
          return index >= first && index < last;
        });
        if (inside && (!goal.midYear || isAfterMidYear(slot, goal.startYear)))
          found.push(slot);
      }
    return found.sort(byTime);
  };

  const here = [...unit.offerings]
    .filter(
      ([, places]) =>
        !goal.campuses.length ||
        places.some((place) => goal.campuses.includes(place))
    )
    .map(([id]) => id);
  if (!here.length || here.some((id) => goal.open.includes(id)))
    return slots(goal.open);
  return slots(new Set([...goal.open, ...here]));
};

/** The wanted units and everything that could be a prerequisite of them */
const candidatesFor = (
  goal: Goal,
  catalogue: Catalogue,
  spare: ReadonlySet<string>
): Unit[] => {
  const done = new Set(goal.done);
  const found = new Map<string, Unit>();
  const add = (unit?: Unit) => {
    if (
      unit &&
      unit.code !== ELECTIVE &&
      !done.has(unit.code) &&
      !spare.has(unit.code)
    )
      found.set(unit.code, unit);
  };
  for (const code of goal.wanted) add(catalogue.units.get(code));
  for (const { code } of goal.locked) add(catalogue.units.get(code));
  // A Map visits entries added while it is being walked
  for (const unit of found.values())
    for (const group of [...unit.prerequisites, ...unit.corequisites])
      if (undecidable(group, catalogue, done) !== 'gone')
        for (const other of unitsFor(group, catalogue))
          if (!found.has(other.code)) add(other);
  return [...found.values()];
};

/** Whether the units a group asks for have left the handbook */
const isLost = (
  group: Group,
  catalogue: Catalogue,
  done: ReadonlySet<string>
) =>
  undecidable(
    group.unclear ? { ...group, unclear: false } : group,
    catalogue,
    done
  ) === 'gone';

/**
 * How many semesters should come before a unit whose prerequisites have left
 * the handbook. Nothing else in the data holds such a unit back, so its level
 * does: levels 1 to 4 are the years of a bachelor's degree. Units already
 * passed count as time studied. 0 for every other unit.
 */
const semestersBefore = (unit: Unit, goal: Goal, catalogue: Catalogue) => {
  const level = Number(unit.code[3]);
  const doneCodes = new Set(goal.done);
  if (
    level < 2 ||
    level > 4 ||
    !unit.prerequisites.some((group) => isLost(group, catalogue, doneCodes))
  )
    return 0;
  const passed = goal.done.reduce(
    // A unit no longer listed has unknown credit points, nearly always 6
    (sum, code) => sum + (catalogue.units.get(code)?.creditPoints ?? 6),
    0
  );
  return Math.max(0, 2 * (level - 1) - Math.floor(passed / STANDARD_LOAD));
};

/** How many semesters of the plan are over when a slot starts */
const semestersUntil = (slot: Slot, goal: Goal) => {
  const { term, offset } = slot.period.load[0];
  const first = termIndex(goal.startYear, goal.midYear ? 'sem2' : 'sem1');
  let count = 0;
  for (let i = first; i < termIndex(slot.year + offset, term); i++)
    if (['sem1', 'sem2'].includes(TERM_ORDER[i % TERM_ORDER.length])) count++;
  return count;
};

/** What tells one group from another, whoever has the rule */
const groupKey = ({ need, codes, prefixes, unclear }: Group) =>
  // An unclear group rules nothing out, unlike a clear one with the same units
  `${need}/${[...codes].join()}/${prefixes.join()}/${unclear}`;

const areaOf = (code: string) => code.slice(0, 3);

/**
 * "2 of any level 1 Arts unit" has a hundred answers that differ in name only.
 * Units with the same rules, offerings and uses are swappable, so a plan with
 * any of them exists exactly when one with the first few does: the ones a group
 * needs earliest, with electives in place of the rest. Returns the others.
 */
const spareUnits = (units: Unit[], goal: Goal, catalogue: Catalogue) => {
  const own = new Set([...goal.wanted, ...goal.locked.map(({ code }) => code)]);
  const codes = new Set([...units.map(({ code }) => code), ...goal.done]);
  const prohibited = new Set(
    [...units, ...goal.done.map((code) => findUnit(code, catalogue))].flatMap(
      (unit) => [...unit.prohibitions]
    )
  );
  const groups = new Map<string, Group>();
  for (const unit of units)
    for (const group of [...unit.prerequisites, ...unit.corequisites])
      groups.set(groupKey(group), { ...group, owner: '' });
  const uses = [...groups.values()];
  const open = new Set(slotsFor(catalogue.units.get(ELECTIVE)!, goal));

  const alike = new Map<string, { needed: number; units: Unit[] }>();
  for (const unit of units) {
    const { code } = unit;
    const slots = slotsFor(unit, goal);
    if (
      own.has(code) ||
      prohibited.has(code) ||
      unit.creditPoints % 6 ||
      // More than the limit is allowed for one unit, but not for electives
      unit.creditPoints > goal.limit ||
      [...unit.prohibitions].some((other) => codes.has(other)) ||
      !slots.every((slot) => open.has(slot))
    )
      continue;
    const usedBy = uses.filter((group) => countsTowards(code, group));
    const rules = [unit.prerequisites, unit.corequisites].map((list) =>
      list.map(groupKey)
    );
    const key = JSON.stringify([
      usedBy.map((group) => [
        uses.indexOf(group),
        // A big unit can count twice, unless the group names it
        unit.creditPoints > 6 && group.codes.has(code),
      ]),
      rules,
      // A unit cannot count towards its own rule, so there it is not alike
      usedBy.some((group) => rules.flat().includes(groupKey(group)))
        ? code
        : '',
      unit.cpRequired,
      unit.creditPoints,
      unit.permission,
      unit.written,
      [...unit.prerequisites, ...unit.corequisites].map(
        ({ loosened }) => loosened
      ),
      semestersBefore(unit, goal, catalogue),
      slots.map(
        (slot) =>
          offeringIssue(unit, slot, goal.campuses, catalogue.year)?.level ?? 0
      ),
    ]);
    const group = alike.get(key) ?? {
      // Twice, as the first to start may not be the first to end
      needed: 2 * Math.max(...usedBy.map(({ need }) => need)),
      units: [],
    };
    group.units.push(unit);
    alike.set(key, group);
  }

  const areas = new Set([...own].map(areaOf));
  return [...alike.values()].flatMap(({ needed, units: same }) =>
    same
      .sort(
        (a, b) =>
          Number(areas.has(areaOf(b.code))) - Number(areas.has(areaOf(a.code)))
      )
      .slice(needed)
      .map(({ code }) => code)
  );
};

/** Units kept for each group on top of the ones it needs */
const ALTERNATIVES = 3;

/**
 * All but the units that take the fewest others to get into. A plan found with
 * just these is a plan, but nothing follows when there is none.
 */
const distantUnits = (units: Unit[], goal: Goal, catalogue: Catalogue) => {
  const doneCodes = new Set(goal.done);
  const groupsOf = (unit: Unit) =>
    [...unit.prerequisites, ...unit.corequisites].filter(
      (group) => !undecidable(group, catalogue, doneCodes)
    );
  const members = new Map<string, Unit[]>();
  for (const unit of units)
    for (const group of groupsOf(unit)) {
      const key = groupKey(group);
      if (!members.has(key)) members.set(key, [...unitsFor(group, catalogue)]);
    }

  const cost = new Map<string, number>(goal.done.map((code) => [code, 0]));
  const costOf = ({ code }: Unit) => cost.get(code) ?? Infinity;
  const possible = units.filter((unit) =>
    slotsFor(unit, goal).some(
      (slot) =>
        offeringIssue(unit, slot, goal.campuses, catalogue.year)?.level !==
        'error'
    )
  );
  // Costs only go down, so this ends
  for (let changed = true; changed; ) {
    changed = false;
    for (const same of members.values())
      same.sort((a, b) => costOf(a) - costOf(b));
    for (const unit of possible) {
      let total = unit.creditPoints;
      for (const group of groupsOf(unit))
        for (let i = 0; i < group.need; i++) {
          const other = members.get(groupKey(group))![i];
          total += other ? costOf(other) : Infinity;
        }
      if (total < costOf(unit)) {
        cost.set(unit.code, total);
        changed = true;
      }
    }
  }

  const own = new Set([...goal.wanted, ...goal.locked.map(({ code }) => code)]);
  const near = new Set(units.filter(({ code }) => own.has(code)));
  for (const unit of near)
    for (const group of groupsOf(unit))
      for (const other of members
        .get(groupKey(group))!
        .slice(0, group.need + ALTERNATIVES))
        near.add(other);
  return units.filter((unit) => !near.has(unit)).map(({ code }) => code);
};

interface Choice {
  unit: Unit;
  slot: Slot;
  literal: number;
}

/** Which candidates to search: all, one of each kind, or just the nearest */
type Scope = 'all' | 'distinct' | 'near';

const build = (goal: Goal, catalogue: Catalogue, scope: Scope) => {
  const solver = new PbSolver();
  const doneCodes = new Set(goal.done);
  const done = goal.done.map((code) => findUnit(code, catalogue));
  const creditUnknown = goal.done.some((code) => !catalogue.units.has(code));
  const lockedSlots = new Map<string, Slot>();
  for (const { code, slot } of goal.locked)
    if (code !== ELECTIVE) lockedSlots.set(code, slot);
  const wanted = new Set([...goal.wanted, ...lockedSlots.keys()]);

  /* --------------------------------- Rules --------------------------------- */

  // Every rule has a switch, so the solver can say which ones conflict
  const rules = new Map<string, number>();
  const ruleLiteral = (rule: string) => {
    let literal = rules.get(rule);
    if (literal === undefined) {
      literal = solver.newVariable(true);
      rules.set(rule, literal);
    }
    return literal;
  };
  const atLeast = (terms: Term[], bound: number, rule: string) => {
    if (bound > 0)
      solver.addAtLeast([...terms, [bound, not(ruleLiteral(rule))]], bound);
  };
  const atMost = (terms: Term[], bound: number, rule: string) =>
    atLeast(
      terms.map(([weight, literal]) => [weight, not(literal)]),
      terms.reduce((sum, [weight]) => sum + weight, 0) - bound,
      rule
    );

  /** How many semesters too early a unit is, see semestersBefore() */
  const early: Term[] = [];
  /** Every place of the units that should wait */
  const late = new Set<number>();

  /** Each one stands for a "check" the plan would carry */
  const checks: Term[] = [];
  const newCheck = () => {
    const literal = solver.newVariable();
    checks.push([1, literal]);
    return literal;
  };

  // Many units ask for the same thing in the same slot, such as "2 of any level
  // 1 Arts unit", so each sum is stated once: the literal implies the sum.
  const sums = new Map<string, number>();
  const reaches = (key: string, bound: number, terms: () => Term[]) => {
    let literal = sums.get(key);
    if (literal === undefined) {
      literal = solver.newVariable();
      sums.set(key, literal);
      solver.addAtLeast([...terms(), [bound, not(literal)]], bound);
    }
    return literal;
  };

  /* -------------------------------- Choices -------------------------------- */

  const spares = new Set<string>();
  let units = candidatesFor(goal, catalogue, spares);
  const reach = units.length;
  if (scope === 'near') {
    for (const code of distantUnits(units, goal, catalogue)) spares.add(code);
    units = candidatesFor(goal, catalogue, spares);
  }
  while (scope === 'distinct') {
    const found = spareUnits(units, goal, catalogue);
    if (!found.length) break;
    for (const code of found) spares.add(code);
    units = candidatesFor(goal, catalogue, spares);
  }
  const choicesOf = new Map<string, Choice[]>();
  for (const unit of units) {
    const lock = lockedSlots.get(unit.code);
    const slots = slotsFor(unit, goal);
    if (lock && !slots.includes(lock)) slots.push(lock);
    const choices = slots.map((slot) => ({
      unit,
      slot,
      literal: solver.newVariable(),
    }));
    choicesOf.set(unit.code, choices);
    solver.addAtMost(
      choices.map(({ literal }) => [1, literal]),
      1
    );
    if (wanted.has(unit.code))
      solver.addClause(choices.map(({ literal }) => literal));
    if (lock)
      atLeast(
        [[1, choices[slots.indexOf(lock)].literal]],
        1,
        `lock:${unit.code}`
      );
  }

  // Electives go in as "at least n of them in this semester". `many` is any
  // number of them, which only the load limit forbids.
  const electives = new Map<Slot, number[]>();
  const many = new Map<Slot, number>();
  const lockedElectives = goal.locked.filter(({ code }) => code === ELECTIVE);
  const perSemester = Math.max(1, Math.floor(goal.limit / 6));
  const elective = catalogue.units.get(ELECTIVE)!;
  for (const slot of [
    ...slotsFor(elective, goal),
    ...lockedElectives.map(({ slot }) => slot),
  ]) {
    if (electives.has(slot)) continue;
    const locked = lockedElectives.filter((item) => item.slot === slot).length;
    const literals = Array.from({ length: Math.max(perSemester, locked) }, () =>
      solver.newVariable()
    );
    for (let i = 1; i < literals.length; i++)
      solver.addClause([not(literals[i]), literals[i - 1]]);
    electives.set(slot, literals);
    for (const literal of literals.slice(0, locked))
      atLeast([[1, literal]], 1, `lock:${ELECTIVE}`);
    many.set(slot, solver.newVariable());
    atLeast([[1, not(many.get(slot)!)]], 1, 'limit');
  }
  const electiveLiterals = [...electives.values()].flat();
  const wantedElectives =
    lockedElectives.length +
    goal.wanted.filter((code) => code === ELECTIVE).length;
  solver.addAtLeast(
    [
      ...electiveLiterals.map((literal): Term => [1, literal]),
      ...[...many.values()].map((literal): Term => [wantedElectives, literal]),
    ],
    wantedElectives
  );

  /* ------------------------------- Unit rules ------------------------------ */

  for (const unit of units) {
    const { code } = unit;
    const choices = choicesOf.get(code)!;

    // Checks the unit brings along wherever it goes
    const always =
      Number(unit.permission) +
      Number(unit.written) +
      [...unit.prerequisites, ...unit.corequisites].filter(
        (group) =>
          group.loosened || undecidable(group, catalogue, doneCodes) === 'gone'
      ).length;
    const wait = semestersBefore(unit, goal, catalogue);
    for (const { slot, literal } of choices) {
      if (wait) late.add(literal);
      const tooEarly = wait && wait - semestersUntil(slot, goal);
      if (tooEarly > 0) early.push([tooEarly, literal]);
      const oversized = loadShares(unit, slot).filter(
        ({ credits }) => credits > Math.min(goal.limit, STANDARD_LOAD)
      ).length;
      if (always + oversized) checks.push([always + oversized, literal]);
      const issue = offeringIssue(unit, slot, goal.campuses, catalogue.year);
      if (issue?.level === 'error') atLeast([[1, not(literal)]], 1, issue.rule);
      else if (issue) checks.push([1, literal]);
    }

    for (const kind of ['prerequisite', 'corequisite'] as const) {
      const groups =
        kind === 'prerequisite' ? unit.prerequisites : unit.corequisites;
      groups.forEach((group, g) => {
        const why = undecidable(group, catalogue, doneCodes);
        if (why === 'gone') return;
        const rule = `${kind}:${code}:${g}`;
        const from = done.reduce(
          (sum, other) => {
            const credit = groupCredit(kind, unit, group, other, 'before');
            return {
              sure: sum.sure + credit.sure,
              maybe: sum.maybe + credit.maybe,
            };
          },
          { sure: 0, maybe: 0 }
        );
        // All that groupCredit() looks at besides the group itself
        const alike = [
          kind,
          groupKey(group),
          group.prefixes.some((prefix) => code.startsWith(prefix)) ? code : '',
          ...unit.corequisites
            .flatMap(({ codes }) => [...codes])
            .filter((other) => countsTowards(other, group)),
        ].join('|');
        const credits = (slot: Slot, level: 'sure' | 'maybe') => () =>
          [...choicesOf]
            .filter(([other]) => countsTowards(other, group))
            .flatMap(([, otherChoices]) => otherChoices)
            .map(
              (other): Term => [
                groupCredit(
                  kind,
                  unit,
                  group,
                  other.unit,
                  relationOf(other.slot, slot)
                )[level],
                other.literal,
              ]
            )
            .filter(([credit]) => credit);
        const need = group.need - from.maybe;
        const needSure = group.need - from.sure;
        let check: number | undefined;
        for (const { slot, literal } of choices) {
          const key = `${alike}|${slot.key}`;
          if (!why && need > 0)
            solver.addClause([
              not(literal),
              reaches(`${key}|maybe`, need, credits(slot, 'maybe')),
              not(ruleLiteral(rule)),
            ]);
          // A loosened group is a check already, met or not
          if (needSure > 0 && !group.loosened) {
            check ??= newCheck();
            solver.addClause([
              not(literal),
              reaches(`${key}|sure`, needSure, credits(slot, 'sure')),
              check,
            ]);
          }
        }
      });
    }

    if (unit.cpRequired && !creditUnknown) {
      const need =
        unit.cpRequired -
        done.reduce((sum, { creditPoints }) => sum + creditPoints, 0);
      if (need > 0) {
        const check = newCheck();
        const credits =
          (slot: Slot, level: 'sure' | 'maybe', bound: number) => () => {
            const list: Term[] = [];
            for (const choice of [...choicesOf.values()].flat())
              list.push([
                creditBefore(choice.unit, relationOf(choice.slot, slot))[level],
                choice.literal,
              ]);
            for (const [electiveSlot, literals] of electives) {
              const relation = relationOf(electiveSlot, slot);
              const credit = creditBefore(elective, relation)[level];
              for (const item of literals) list.push([credit, item]);
              if (credit) list.push([bound, many.get(electiveSlot)!]);
            }
            return list.filter(([credit]) => credit);
          };
        for (const { slot, literal } of choices) {
          const key = `credit|${slot.key}`;
          // The sum is over every unit, so this one's own credit goes on top
          const most = need + unit.creditPoints;
          solver.addClause([
            not(literal),
            reaches(`${key}|maybe|${most}`, most, credits(slot, 'maybe', most)),
            not(ruleLiteral(`credit:${code}`)),
          ]);
          solver.addClause([
            not(literal),
            reaches(`${key}|sure|${need}`, need, credits(slot, 'sure', need)),
            check,
          ]);
        }
      }
    }

    /* ------------------------------ Prohibitions ----------------------------- */

    for (const other of done) {
      if (unit.prohibitions.has(other.code))
        for (const { literal } of choices)
          atLeast([[1, not(literal)]], 1, prohibitionRule(code, other.code));
      else if (other.prohibitions.has(code))
        for (const { literal } of choices) checks.push([1, literal]);
    }
    for (const otherCode of unit.prohibitions) {
      const otherChoices = choicesOf.get(otherCode);
      if (!otherChoices) continue;
      const both = otherChoices[0].unit.prohibitions.has(code);
      if (both && otherCode < code) continue;
      const rule = prohibitionRule(code, otherCode);
      if (both) {
        atMost(
          [...choices, ...otherChoices].map(({ literal }) => [1, literal]),
          1,
          rule
        );
        continue;
      }
      // Only this unit lists the other, so the other may still follow it
      for (const { slot, literal } of choices)
        atMost(
          [
            [1, literal],
            ...otherChoices
              .filter((choice) => relationOf(choice.slot, slot) !== 'after')
              .map((choice): Term => [1, choice.literal]),
          ],
          1,
          rule
        );
      solver.addAtMost(
        [
          ...[...choices, ...otherChoices].map(
            ({ literal }): Term => [1, literal]
          ),
          [1, not(newCheck())],
        ],
        2
      );
    }
  }

  /* ------------------------------- Study load ------------------------------ */

  // Credit points count double, a year-long unit has 3 in each semester
  const terms = new Map<number, Term[]>();
  const spread = (unit: Unit, slot: Slot, literal: number) => {
    for (const { year, term, credits } of loadShares(unit, slot)) {
      const index = termIndex(year, term);
      const list = terms.get(index) ?? [];
      list.push([2 * Math.min(credits, goal.limit), literal]);
      terms.set(index, list);
    }
  };
  const all = [...choicesOf.values()].flat();
  for (const { unit, slot, literal } of all) spread(unit, slot, literal);
  for (const [slot, literals] of electives)
    for (const literal of literals) spread(elective, slot, literal);

  const indexes = [...terms.keys()].sort((a, b) => a - b);
  for (const index of indexes) {
    const list = terms.get(index)!;
    atMost(list, 2 * goal.limit, 'limit');
    // Loose enough with the check to allow anything, as only the rule above,
    // which can be switched off, may forbid a load
    const over =
      list.reduce((sum, [weight]) => sum + weight, 0) - 2 * STANDARD_LOAD;
    if (goal.limit > STANDARD_LOAD && over > 0)
      solver.addAtMost(
        [...list, [over, not(newCheck())]],
        2 * STANDARD_LOAD + over
      );
  }

  // The same limit seen over runs of terms. It adds no rule, but lets the
  // solver see at once that nine units do not fit in eight places.
  const fits = (inside: (index: number) => boolean) => {
    const capacity =
      2 * goal.limit * indexes.filter((index) => inside(index)).length;
    const list: Term[] = [];
    for (const code of wanted) {
      const choices = choicesOf.get(code);
      if (!choices) continue;
      const within = solver.newVariable();
      const outside: number[] = [];
      for (const { unit, slot, literal } of choices)
        if (
          loadShares(unit, slot).every(({ year, term }) =>
            inside(termIndex(year, term))
          )
        )
          solver.addClause([not(literal), within]);
        else outside.push(literal);
      solver.addClause([within, ...outside]);
      const { creditPoints } = choices[0].unit;
      list.push([2 * Math.min(creditPoints, goal.limit), within]);
    }
    atMost(list, capacity, 'limit');
  };
  if (wanted.size > 1) {
    for (const index of indexes) {
      fits((other) => other <= index);
      if (index !== indexes[0]) fits((other) => other >= index);
    }
    for (const term of TERM_ORDER)
      if (indexes.some((i) => TERM_ORDER[i % TERM_ORDER.length] === term))
        fits((i) => TERM_ORDER[i % TERM_ORDER.length] === term);
  }

  return {
    solver,
    rules,
    checks,
    early,
    late,
    all,
    electives,
    electiveLiterals,
    terms,
    indexes,
    wanted,
    reach,
    complete: !spares.size,
  };
};

type Model = ReturnType<typeof build>;

/** Milliseconds kept for moving units with lost prerequisites back */
const EARLY_BUDGET = 500;

/**
 * Fewest checks, then fewest extra credit points, no unit with lost
 * prerequisites too early, soonest finish, evenest load
 */
const improve = (model: Model, limit: number, deadline: number) => {
  const { solver, checks, early, all, electiveLiterals, terms } = model;
  const { late, indexes, wanted } = model;

  // A pulled-in unit costs a little more than an elective of the same size,
  // and least when it comes from an area the student already studies
  const areas = new Set([...wanted].map(areaOf));
  const extras: Term[] = [
    ...electiveLiterals.map((literal): Term => [60, literal]),
    ...all
      .filter(({ unit }) => !wanted.has(unit.code))
      .map(
        ({ unit, literal }): Term => [
          10 * unit.creditPoints + (areas.has(areaOf(unit.code)) ? 1 : 2),
          literal,
        ]
      ),
  ];

  let result = minimise(solver, checks, deadline);
  let proven = result.proven;
  let best = result.best;
  const then = (cost: Term[], until = deadline) => {
    if (!cost.length) return;
    result = minimise(solver, cost, until);
    proven &&= result.proven;
    best = result.best ?? best;
  };

  then(extras);
  // Worth a wait: without it a third-year unit can end up in the first semester
  then(early, Math.max(deadline, performance.now() + EARLY_BUDGET));

  const finishSoon = (counts: (literal: number) => boolean) => {
    // running[i]: something still runs in term i or later
    const running = indexes.map(() => solver.newVariable());
    indexes.forEach((index, i) => {
      if (i) solver.addClause([not(running[i]), running[i - 1]]);
      for (const [, literal] of terms.get(index)!)
        if (counts(literal)) solver.addClause([not(literal), running[i]]);
    });
    then(running.map((literal) => [1, literal]));
  };
  // One unit that has to wait should not spread the others over the years
  if (late.size) finishSoon((literal) => !late.has(literal));
  finishSoon(() => true);

  // Each further 6 credit points in a term costs more than the one before
  const loadCost: Term[] = [];
  for (const index of indexes) {
    const term = TERM_ORDER[index % TERM_ORDER.length];
    const main = term === 'sem1' || term === 'sem2';
    const steps = Array.from({ length: Math.ceil(limit / 6) }, () =>
      solver.newVariable()
    );
    steps.forEach((literal, step) =>
      loadCost.push([2 * step + (main ? 1 : 8), literal])
    );
    solver.addAtMost(
      [
        ...terms.get(index)!,
        ...steps.map((literal): Term => [12, not(literal)]),
      ],
      12 * steps.length
    );
  }
  then(loadCost);

  return { best, proven };
};

/** The smallest set of rules that cannot all hold, given one that cannot */
const smallestConflict = (
  model: Model,
  core: readonly number[],
  deadline: number
) => {
  const { solver, rules } = model;
  const everyRule = [...rules.values()];

  // Drop whatever is not needed, until every rule left is
  let conflict = [...core];
  for (const rule of core) {
    if (!conflict.includes(rule)) continue;
    const outcome = solver.solve(
      conflict.filter((other) => other !== rule),
      deadline
    );
    if (outcome.status === 'timeout') return { conflict, smallest: false };
    if (outcome.status === 'unsat') conflict = outcome.core;
  }

  // Any conflict has to include a rule from each "way out", a set of rules
  // without which the rest can hold. So the smallest set that touches every
  // way out found so far is a lower bound, and is the answer once it conflicts.
  const waysOut: number[][] = [];
  while (conflict.length > 1) {
    const hitting = new PbSolver();
    const picks = new Map<number, number>();
    for (const wayOut of waysOut)
      hitting.addClause(
        wayOut.map((rule) => {
          if (!picks.has(rule)) picks.set(rule, hitting.newVariable());
          return picks.get(rule)!;
        })
      );
    const { best, proven } = minimise(
      hitting,
      [...picks.values()].map((literal): Term => [1, literal]),
      deadline
    );
    if (!best || !proven) return { conflict, smallest: false };
    const picked = [...picks]
      .filter(([, literal]) => best.isTrue(literal))
      .map(([rule]) => rule);
    if (picked.length >= conflict.length) break;

    // Keep as many other rules as possible, giving up one per conflict
    const kept = new Set(everyRule);
    const pickedSet = new Set(picked);
    for (;;) {
      const outcome = solver.solve(
        [...picked, ...[...kept].filter((rule) => !pickedSet.has(rule))],
        deadline
      );
      if (outcome.status === 'timeout') return { conflict, smallest: false };
      if (outcome.status === 'sat') break;
      const spare = outcome.core.find((rule) => !pickedSet.has(rule));
      if (spare === undefined) return { conflict: picked, smallest: true };
      kept.delete(spare);
    }
    waysOut.push(everyRule.filter((rule) => !kept.has(rule)));
  }
  return { conflict, smallest: true };
};

const solveAll = ({ solver, rules }: Model, deadline: number) =>
  solver.solve([...rules.values()], deadline);

/** Milliseconds for a plan from the nearest units */
const NEAR_BUDGET = 2500;

/**
 * Some units can be reached in hundreds of ways ("8 of any Arts unit"). When
 * going through all of them takes long, a plan from the nearest ones will do.
 */
const search = (
  goal: Goal,
  catalogue: Catalogue,
  { search: budget, patience }: Pick<Budget, 'search' | 'patience'>
) => {
  const start = performance.now();
  const model = build(goal, catalogue, 'distinct');
  let outcome = solveAll(model, start + Math.min(patience, budget));
  if (outcome.status !== 'timeout') return { model, outcome, near: false };

  const nearModel = build(goal, catalogue, 'near');
  const nearOutcome = solveAll(
    nearModel,
    Math.min(start + budget, performance.now() + NEAR_BUDGET)
  );
  if (nearOutcome.status === 'sat')
    return { model: nearModel, outcome: nearOutcome, near: true };

  // Goes on from what the first try learnt
  outcome = solveAll(model, start + budget);
  return { model, outcome, near: false };
};

export const autoPlan = (
  goal: Goal,
  catalogue: Catalogue,
  budget: Budget = DEFAULT_BUDGET
): AutoPlan => {
  const found = search(goal, catalogue, budget);
  let { model, outcome } = found;
  // The conflict should name every unit in it, spare or not
  if (outcome.status === 'unsat' && !model.complete && model.reach <= 80) {
    const whole = build(goal, catalogue, 'all');
    const again = solveAll(whole, performance.now() + budget.explain);
    if (again.status !== 'timeout') {
      model = whole;
      outcome = again;
    }
  }
  if (outcome.status === 'timeout') return { status: 'timeout' };
  const { solver, rules, all, electives } = model;

  if (outcome.status === 'unsat') {
    const { conflict, smallest } = smallestConflict(
      model,
      outcome.core,
      performance.now() + budget.explain
    );
    const names = new Map([...rules].map(([rule, literal]) => [literal, rule]));
    return {
      status: 'impossible',
      conflict: conflict.map((literal) => names.get(literal)!),
      smallest: smallest && model.complete,
    };
  }

  for (const literal of rules.values()) solver.addClause([literal]);
  const { best, proven } = improve(
    model,
    goal.limit,
    performance.now() + budget.improve
  );
  const { isTrue } = best ?? outcome;
  const placements: Placement[] = all
    .filter(({ literal }) => isTrue(literal))
    .map(({ unit, slot }) => ({ code: unit.code, slot }));
  for (const [slot, literals] of electives)
    for (const literal of literals)
      if (isTrue(literal)) placements.push({ code: ELECTIVE, slot });
  return {
    status: 'found',
    placements: placements.sort((a, b) => byTime(a.slot, b.slot)),
    proven: proven && !found.near,
  };
};

/** Something to loosen when no plan exists */
export type Fix =
  | { kind: 'limit'; limit: number }
  | { kind: 'years'; years: number }
  | { kind: 'open'; open: string[] }
  | { kind: 'campuses' }
  | { kind: 'unlock' }
  | { kind: 'drop'; code: string };

export const applyFix = (goal: Goal, fix: Fix): Goal => {
  switch (fix.kind) {
    case 'limit':
      return { ...goal, limit: fix.limit };
    case 'years':
      return { ...goal, years: fix.years };
    case 'open':
      return { ...goal, open: fix.open };
    case 'campuses':
      return { ...goal, campuses: [] };
    case 'unlock':
      return {
        ...goal,
        wanted: [...goal.wanted, ...goal.locked.map(({ code }) => code)],
        locked: [],
      };
    case 'drop':
      return {
        ...goal,
        wanted: goal.wanted.filter((code) => code !== fix.code),
        locked: goal.locked.filter(({ code }) => code !== fix.code),
      };
  }
};

/** The single changes that make a plan possible */
export const findFixes = (
  goal: Goal,
  catalogue: Catalogue,
  conflict: readonly string[],
  budget = { search: 1000, patience: 300 }
): Fix[] => {
  const intensive = ['SSB', 'WS', 'SSA'];
  const inConflict = new Set(conflict.flatMap((rule) => rule.split(':')));
  const own = new Set([...goal.wanted, ...goal.locked.map(({ code }) => code)]);
  const works = (fix: Fix) =>
    search(applyFix(goal, fix), catalogue, budget).outcome.status === 'sat';
  const fixes: Fix[] = [];
  if (intensive.some((id) => !goal.open.includes(id)))
    fixes.push({
      kind: 'open',
      open: [...new Set([...goal.open, ...intensive])],
    });
  // The fewest more years that will do, if any number does
  if (goal.years < MAX_YEARS && works({ kind: 'years', years: MAX_YEARS })) {
    let years = goal.years + 1;
    while (years < MAX_YEARS && !works({ kind: 'years', years })) years++;
    fixes.push({ kind: 'years', years });
  }
  if (goal.limit < 30) fixes.push({ kind: 'limit', limit: goal.limit + 6 });
  if (goal.campuses.length) fixes.push({ kind: 'campuses' });
  if (goal.locked.length) fixes.push({ kind: 'unlock' });
  for (const code of own)
    if (inConflict.has(code)) fixes.push({ kind: 'drop', code });

  return fixes.filter((fix) => fix.kind === 'years' || works(fix));
};
