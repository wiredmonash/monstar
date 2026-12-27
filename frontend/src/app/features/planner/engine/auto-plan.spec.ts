import {
  applyFix,
  AutoPlan,
  autoPlan,
  Budget,
  findFixes,
  Fix,
  Goal,
  slotsFor,
} from './auto-plan';
import { Catalogue, countsTowards, ELECTIVE } from './catalogue';
import { periodById, slotOf } from './periods';
import { checkPlan, Placement } from './rules';
import { catalogueOf, place, randomFrom, rawUnit } from './testing';

const NO_LIMIT: Budget = {
  search: Infinity,
  patience: Infinity,
  improve: Infinity,
  explain: Infinity,
};

const goalOf = (wanted: string, more: Partial<Goal> = {}): Goal => ({
  wanted: wanted.split(' ').filter(Boolean),
  done: [],
  locked: [],
  campuses: [],
  limit: 24,
  startYear: 2027,
  years: 1,
  midYear: false,
  open: ['S1', 'S2'],
  ...more,
});

const check = (placements: Placement[], goal: Goal, catalogue: Catalogue) =>
  checkPlan(
    {
      placements,
      done: goal.done,
      campuses: goal.campuses,
      limit: goal.limit,
    },
    catalogue
  );

/** Small enough to try every plan, and tight enough that many have none */
const randomCase = (seed: number) => {
  const random = randomFrom(seed);
  const codes = ['AAA1001', 'AAA1002', 'AAA2001', 'AAA2002'];
  const groups = (self: string) =>
    random
      .some([0, 1], 0.35)
      .map(() => {
        const units = random.some(
          [...codes.filter((code) => code !== self), 'AAA9999', 'AAA1…', '?'],
          0.3
        );
        return {
          need: 1 + random.below(2),
          units,
          loosened: random.chance(0.15) || undefined,
        };
      })
      .filter(({ units }) => units.length > 0);
  const catalogue = catalogueOf(
    ...codes.map((code) =>
      rawUnit(code, {
        creditPoints: random.chance(0.15) ? 12 : 6,
        offerings: Object.fromEntries(
          random
            .some(
              [
                'First semester',
                'Second semester',
                'Winter semester',
                'Full year',
              ],
              0.55
            )
            .map((period) => [
              period,
              random.pick([['Clayton'], ['Clayton'], ['Malaysia']]),
            ])
        ),
        prerequisites: groups(code),
        corequisites: random.chance(0.4) ? groups(code) : [],
        prohibitions: random.some(
          codes.filter((other) => other !== code),
          0.12
        ),
        cpRequired: random.chance(0.2) ? 6 * (1 + random.below(3)) : 0,
        permission: random.chance(0.1) || undefined,
        written: random.chance(0.1) || undefined,
        discontinued: random.chance(0.04) || undefined,
      })
    )
  );
  const goal = goalOf(random.some(codes, 0.5).join(' '), {
    done: random.chance(0.2) ? [random.pick([...codes, 'AAA9999'])] : [],
    limit: random.pick([6, 12, 12, 30]),
    campuses: random.chance(0.5) ? ['Clayton'] : [],
    midYear: random.chance(0.1),
    open: random.pick([
      ['S1', 'S2'],
      ['S1', 'S2', 'WS'],
    ]),
  });
  if (random.chance(0.15)) goal.wanted = [...goal.wanted, ELECTIVE];
  if (random.chance(0.25))
    goal.locked = place({
      [random.pick(['2027S1', '2027S2'])]: random.pick(codes),
    });
  return { goal, catalogue };
};

/** The wanted units and all that could lead to them, found the slow way */
const reachOf = (goal: Goal, catalogue: Catalogue) => {
  const reach = new Set([
    ...goal.wanted,
    ...goal.locked.map(({ code }) => code),
  ]);
  for (const code of reach) {
    const unit = catalogue.units.get(code)!;
    if (goal.done.includes(code)) continue;
    for (const group of [...unit.prerequisites, ...unit.corequisites]) {
      const useful = [...catalogue.units.values()].filter(
        (other) => !other.gone && countsTowards(other.code, group)
      );
      const past = goal.done.filter(
        (other) =>
          countsTowards(other, group) &&
          !useful.some((known) => known.code === other)
      );
      if (group.unclear || useful.length + past.length >= group.need)
        for (const other of useful) reach.add(other.code);
    }
  }
  return reach;
};

/** Semesters that units which should wait come before their year */
const earlyIn = (plan: Placement[], goal: Goal, catalogue: Catalogue) => {
  const passed = goal.done
    .map((code) => catalogue.units.get(code)?.creditPoints ?? 6)
    .reduce((sum, credits) => sum + credits, 0);
  let early = 0;
  for (const { code, slot } of plan) {
    if (code[3] !== '2') continue;
    const { prerequisites, corequisites, cpRequired } =
      catalogue.units.get(code)!;
    const noRules =
      !prerequisites.length && !corequisites.length && !cpRequired;
    const lost = prerequisites.some((group) => {
      const left = [...catalogue.units.values()].filter(
        (unit) => !unit.gone && countsTowards(unit.code, group)
      );
      const others = goal.done.filter(
        (other) =>
          countsTowards(other, group) &&
          !left.some((unit) => unit.code === other)
      );
      return left.length + others.length < group.need;
    });
    if (!lost && !noRules) continue;
    // These cases last a year, so only semester 1 can come before anything
    const before =
      !goal.midYear && slot.start >= slotOf(2027, periodById('WS')!).start;
    early += Math.max(0, 2 - Math.floor(passed / 24) - Number(before));
  }
  return early;
};

/** Every plan there is, each with the rules it breaks. None if too many. */
const everyPlan = (goal: Goal, catalogue: Catalogue) => {
  const done = new Set(goal.done);
  const reach = reachOf(goal, catalogue);
  const must = new Set([
    ...goal.wanted,
    ...goal.locked.map(({ code }) => code),
  ]);
  let plans: Placement[][] = [[]];
  for (const unit of catalogue.units.values()) {
    if (!reach.has(unit.code) || unit.code === ELECTIVE || done.has(unit.code))
      continue;
    const locked = goal.locked.filter(({ code }) => code === unit.code);
    const slots = new Set([
      ...slotsFor(unit, goal),
      ...locked.map(({ slot }) => slot),
    ]);
    plans = plans.flatMap((plan) => [
      ...(must.has(unit.code) ? [] : [plan]),
      ...[...slots].map((slot) => [...plan, { code: unit.code, slot }]),
    ]);
  }
  const wantsElectives = goal.wanted.filter((code) => code === ELECTIVE).length;
  const elective = catalogue.units.get(ELECTIVE)!;
  if (
    wantsElectives ||
    [...catalogue.units.values()].some(({ cpRequired }) => cpRequired)
  )
    for (const slot of slotsFor(elective, goal))
      plans = plans.flatMap((plan) =>
        // No rule here takes more than 3, and 6 is over any limit
        [0, 1, 2, 3, 6].map((n) => [
          ...plan,
          ...Array.from({ length: n }, () => ({ code: ELECTIVE, slot })),
        ])
      );
  if (plans.length > 5000) return undefined;
  return plans
    .filter(
      (plan) =>
        plan.filter(({ code }) => code === ELECTIVE).length >= wantsElectives
    )
    .map((plan) => {
      const report = check(plan, goal, catalogue);
      const broken = new Set(
        report.issues
          .flat()
          .filter(({ level }) => level === 'error')
          .map(({ rule }) => rule)
      );
      if (report.loads.some(({ level }) => level === 'error'))
        broken.add('limit');
      for (const lock of goal.locked)
        if (
          !done.has(lock.code) &&
          !plan.some(
            ({ code, slot }) => code === lock.code && slot === lock.slot
          )
        )
          broken.add(`lock:${lock.code}`);
      const extra = plan
        .filter(({ code }) => code === ELECTIVE || !must.has(code))
        .reduce(
          (sum, { code }) => sum + catalogue.units.get(code)!.creditPoints,
          0
        );
      const early = earlyIn(plan, goal, catalogue);
      return { broken, checks: report.checks, extra, early };
    });
};

const conflictsIn = (
  rules: readonly string[],
  plans: { broken: Set<string> }[]
) => plans.every(({ broken }) => rules.some((rule) => broken.has(rule)));

/** Whether some set of `size` rules is broken by every plan */
const conflictOfSize = (
  size: number,
  plans: { broken: Set<string> }[]
): boolean => {
  if (!plans.length) return true;
  if (!size) return false;
  // One of the rules has to be broken by the plan that breaks the fewest
  const fewest = plans.reduce((a, b) =>
    a.broken.size <= b.broken.size ? a : b
  );
  return [...fewest.broken].some((rule) =>
    conflictOfSize(
      size - 1,
      plans.filter(({ broken }) => !broken.has(rule))
    )
  );
};

describe('autoPlan', () => {
  it('matches trying every plan, on random small cases', async () => {
    const seen = { found: 0, impossible: 0, timeout: 0, early: 0 };
    for (let seed = 0; seed < 400; seed++) {
      // Karma drops a browser that is too busy to answer for 15 seconds
      if (seed % 20 === 0) await new Promise((resolve) => setTimeout(resolve));
      const { goal, catalogue } = randomCase(seed);
      const plans = everyPlan(goal, catalogue);
      if (!plans) continue;
      const result: AutoPlan = autoPlan(goal, catalogue, NO_LIMIT);
      const possible = plans.filter(({ broken }) => !broken.size);
      seen[result.status]++;

      if (result.status === 'found') {
        const report = check(result.placements, goal, catalogue);
        if (report.errors) fail(`seed ${seed}: the plan breaks a rule`);
        for (const code of goal.wanted)
          if (
            !goal.done.includes(code) &&
            !result.placements.some((item) => item.code === code)
          )
            fail(`seed ${seed}: ${code} is missing`);
        for (const { code, slot } of goal.locked)
          if (
            !goal.done.includes(code) &&
            !result.placements.some(
              (item) => item.code === code && item.slot === slot
            )
          )
            fail(`seed ${seed}: ${code} moved`);

        const checks = Math.min(...possible.map((plan) => plan.checks));
        if (report.checks !== checks)
          fail(`seed ${seed}: ${report.checks} checks, best is ${checks}`);
        const extra = Math.min(
          ...possible
            .filter((plan) => plan.checks === checks)
            .map((plan) => plan.extra)
        );
        const must = [...goal.wanted, ...goal.locked.map(({ code }) => code)];
        const added = result.placements
          .filter(({ code }) => code === ELECTIVE || !must.includes(code))
          .reduce(
            (sum, { code }) => sum + catalogue.units.get(code)!.creditPoints,
            0
          );
        if (added !== extra)
          fail(`seed ${seed}: adds ${added} credit points, best is ${extra}`);
        const early = Math.min(
          ...possible
            .filter((plan) => plan.checks === checks && plan.extra === extra)
            .map((plan) => plan.early)
        );
        const placed = earlyIn(result.placements, goal, catalogue);
        if (early) seen.early++;
        if (placed !== early)
          fail(`seed ${seed}: ${placed} semesters too early, best is ${early}`);
      } else if (result.status === 'impossible') {
        if (possible.length) fail(`seed ${seed}: a plan does exist`);
        if (!conflictsIn(result.conflict, plans))
          fail(`seed ${seed}: ${result.conflict} do not conflict`);
        if (conflictOfSize(result.conflict.length - 1, plans))
          fail(`seed ${seed}: fewer rules than ${result.conflict} conflict`);
      }
    }
    // Both answers have to be well represented for this to mean anything
    expect(seen.timeout).toBe(0);
    expect(seen.found).toBeGreaterThan(100);
    expect(seen.impossible).toBeGreaterThan(100);
    expect(seen.early).toBeGreaterThan(10);
  }, 60000);

  describe('a unit that only its level holds back', () => {
    const lost = { prerequisites: [{ need: 1, units: ['OLD2004'] }] };
    const catalogue = catalogueOf(
      ...Array.from({ length: 16 }, (_, i) => rawUnit(`AAA${1000 + i}`)),
      rawUnit('AAA2001', lost),
      rawUnit('AAA3001', lost),
      rawUnit('AAA3002'),
      rawUnit('AAA3003', {
        ...lost,
        offerings: { 'First semester': ['Clayton'] },
      }),
      rawUnit('AAA5001', lost),
      rawUnit('AAA1099', lost),
      rawUnit('AAA2002', {
        ...lost,
        offerings: { 'Summer semester B': ['Clayton'] },
      }),
      rawUnit('AAA3004', {
        prerequisites: [{ need: 1, units: ['OLD2004', '?'] }],
      }),
      rawUnit('AAA3005', { prerequisites: [{ need: 1, units: ['AAA1000'] }] }),
      rawUnit('AAA3006', { corequisites: [{ need: 1, units: ['AAA1000'] }] }),
      rawUnit('AAA3007', { cpRequired: 6 })
    );
    const passed = (count: number) =>
      Array.from({ length: count }, (_, i) => `AAA${1000 + i}`);
    const planned = (wanted: string, more: Partial<Goal> = {}) => {
      const goal = goalOf(wanted, { years: 3, ...more });
      const result = autoPlan(goal, catalogue, NO_LIMIT);
      if (result.status !== 'found') throw new Error(result.status);
      expect(result.proven).toBeTrue();
      return {
        checks: check(result.placements, goal, catalogue).checks,
        slotOf: (code: string) =>
          result.placements.find((item) => item.code === code)?.slot.key,
      };
    };

    it('waits for the year of its level, and stays a check', () => {
      const plan = planned('AAA3001');
      expect(plan.slotOf('AAA3001')).toBe('2029S1');
      expect(plan.checks).toBe(1);
      expect(planned('AAA2001').slotOf('AAA2001')).toBe('2028S1');
      // Also when part of the rule cannot be read
      expect(planned('AAA3004').slotOf('AAA3004')).toBe('2029S1');
      // Summer follows a whole year of study
      expect(planned('AAA2002').slotOf('AAA2002')).toBe('2028SSB');
    });

    it('waits without any rule too, but not with one that is met', () => {
      expect(planned('AAA3002').slotOf('AAA3002')).toBe('2029S1');
      expect(planned('AAA3005').slotOf('AAA3005')).toBe('2027S2');
      expect(planned('AAA3006').slotOf('AAA3006')).toBe('2027S1');
      expect(planned('AAA3007').slotOf('AAA3007')).toBe('2027S2');
    });

    it('does not wait at level 1, or above 4, which is not a year', () => {
      for (const code of ['AAA1099', 'AAA5001'])
        expect(planned(code).slotOf(code)).toBe('2027S1');
    });

    it('goes as late as a shorter plan allows', () => {
      const slot = (code: string, more: Partial<Goal>) =>
        planned(code, more).slotOf(code);
      expect(slot('AAA3001', { years: 1 })).toBe('2027S2');
      expect(slot('AAA3001', { years: 2 })).toBe('2028S2');
      expect(slot('AAA3003', { years: 1 })).toBe('2027S1');
    });

    it('counts units already passed as time studied', () => {
      const slot = (done: string[]) =>
        planned('AAA3001', { done }).slotOf('AAA3001');
      expect(slot(passed(8))).toBe('2028S1');
      expect(slot(passed(16))).toBe('2027S1');
      // Passing the old unit meets the rule
      expect(slot(['OLD2004'])).toBe('2027S1');
    });

    it('leaves the other units where they were', () => {
      const others = ['AAA1000', 'AAA1001', 'AAA1002', 'AAA1003'];
      const plan = planned(['AAA3001', ...others].join(' '));
      expect(plan.slotOf('AAA3001')).toBe('2029S1');
      for (const code of others) expect(plan.slotOf(code)).toBe('2027S1');
    });

    it('stays where the student locked it', () => {
      const locked = place({ '2027S1': 'AAA3001' });
      expect(planned('', { locked }).slotOf('AAA3001')).toBe('2027S1');
    });
  });

  it('collects credit points after passing a unit it does not know', () => {
    const catalogue = catalogueOf(rawUnit('AAA1001', { cpRequired: 48 }));
    const goal = goalOf('AAA1001', { done: ['ZZZ1001'], years: 2 });
    const result = autoPlan(goal, catalogue, NO_LIMIT);
    if (result.status !== 'found') return fail(result.status);
    expect(check(result.placements, goal, catalogue).checks).toBe(0);
  });

  describe('with hundreds of alternatives', () => {
    // Each level needs 8 units of any kind from the level below
    const codes = [1, 2, 3].flatMap((level) =>
      Array.from({ length: 120 }, (_, i) => `AAA${level}${100 + i}`)
    );
    const catalogueWith = (...more: Parameters<typeof catalogueOf>) =>
      catalogueOf(
        ...codes.map((code, i) =>
          rawUnit(code, {
            offerings: {
              'First semester': ['Clayton'],
              ...(i % 3 ? {} : { 'Second semester': ['Clayton'] }),
            },
            prerequisites:
              code[3] === '1'
                ? []
                : [{ need: 8, units: [`AAA${Number(code[3]) - 1}…`] }],
          })
        ),
        ...more
      );

    it('finds a way through', () => {
      const catalogue = catalogueWith();
      const goal = goalOf('AAA3100', { years: 4 });
      const result = autoPlan(goal, catalogue);
      if (result.status !== 'found') return fail(result.status);
      expect(check(result.placements, goal, catalogue).errors).toBe(0);
      expect(result.placements.length).toBe(17);
    });

    it('does not ask for the prerequisites of a passed unit', () => {
      const catalogue = catalogueWith(
        rawUnit('BBB1001'),
        rawUnit('AAA2999', { prerequisites: [{ need: 1, units: ['BBB1001'] }] })
      );
      const goal = goalOf('AAA3100', { years: 4, done: ['AAA2999'] });
      const result = autoPlan(goal, catalogue, {
        ...NO_LIMIT,
        patience: 0,
        improve: 0,
      });
      if (result.status !== 'found') return fail(result.status);
      expect(check(result.placements, goal, catalogue).errors).toBe(0);
    });
  });

  it('does not take a unit to check when a like one has nothing to check', () => {
    const others = Array.from({ length: 20 }, (_, i) => `AAA${1000 + i}`);
    const goal = goalOf('AAA2001', { done: ['AAA9999'] });
    for (const doubt of [
      { written: true as const },
      {
        prerequisites: [
          { need: 1, units: ['AAA9999'], loosened: true as const },
        ],
      },
    ]) {
      const catalogue = catalogueOf(
        rawUnit('AAA9999'),
        ...others.map((code) =>
          rawUnit(code, {
            prerequisites: [{ need: 1, units: ['AAA9999'] }],
            ...doubt,
          })
        ),
        rawUnit('AAA1999', {
          prerequisites: [{ need: 1, units: ['AAA9999'] }],
        }),
        rawUnit('AAA2001', { prerequisites: [{ need: 1, units: ['AAA1…'] }] })
      );
      const result = autoPlan(goal, catalogue, NO_LIMIT);
      if (result.status !== 'found') return fail(result.status);
      expect(check(result.placements, goal, catalogue).checks).toBe(0);
    }
  });

  it('counts a loosened rule once, also when it may be met too late', () => {
    const only = (period: string) => ({ offerings: { [period]: ['Clayton'] } });
    const doubted = {
      offerings: {
        'Winter semester': ['Clayton'],
        'Second semester': ['Clayton'],
      },
      prerequisites: [{ need: 1, units: ['AAA1001'], loosened: true as const }],
    };
    const full = ['CCC1001', 'CCC1002', 'CCC1003', 'CCC1004'];
    const catalogue = catalogueOf(
      rawUnit('AAA1001', only('First semester')),
      rawUnit('BBB2001', doubted),
      rawUnit('BBB2002', doubted),
      ...full.map((code) => rawUnit(code, only('Second semester')))
    );
    const goal = goalOf(['AAA1001 BBB2001 BBB2002', ...full].join(' '), {
      limit: 36,
      open: ['S1', 'S2', 'WS'],
    });
    const result = autoPlan(goal, catalogue, NO_LIMIT);
    if (result.status !== 'found') return fail(result.status);
    // Both are a check in winter too, but there they do not overload semester 2
    expect(check(result.placements, goal, catalogue).checks).toBe(2);
  });

  it('names the limit even when it is above the standard load', () => {
    const codes = Array.from({ length: 6 }, (_, i) => `AAA100${i}`);
    const catalogue = catalogueOf(
      ...codes.map((code) =>
        rawUnit(code, { offerings: { 'First semester': ['Clayton'] } })
      )
    );
    const goal = goalOf(codes.join(' '), { limit: 30 });
    const result = autoPlan(goal, catalogue, NO_LIMIT);
    if (result.status !== 'impossible') return fail(result.status);
    expect(new Set(result.conflict)).toEqual(
      new Set(['limit', ...codes.map((code) => `offered:${code}`)])
    );
  });

  // Each has a plan that is lost when units are taken to be alike too easily
  const big = (count: number) =>
    Array.from({ length: count }, (_, i) =>
      rawUnit(`AAA110${i}`, { creditPoints: 12 })
    );
  const once = { 'First semester': ['Clayton'] };
  const lookalikes: [string, Goal, Catalogue][] = [
    [
      'units bigger than the limit',
      goalOf('WWW3001', { limit: 6, years: 3 }),
      catalogueOf(
        ...big(6),
        rawUnit('WWW3001', {
          prerequisites: [{ need: 1, units: ['AAA1…'] }],
          cpRequired: 48,
        })
      ),
    ],
    [
      'big units that count twice',
      goalOf('WWW3001', { limit: 12 }),
      catalogueOf(
        ...big(7),
        rawUnit('WWW3001', {
          offerings: { 'Second semester': ['Clayton'] },
          prerequisites: [
            {
              need: 2,
              units: ['AAA1100', 'AAA1101', 'AAA1102', 'AAA1103', 'AAA1…'],
            },
          ],
        })
      ),
    ],
    ...['UUU2002 UUU2001', 'UUU2001 UUU2002'].map(
      (wanted): [string, Goal, Catalogue] => [
        `a prerequisite that is a corequisite too, ${wanted}`,
        goalOf(wanted),
        catalogueOf(
          rawUnit('AAA1100'),
          rawUnit('UUU2001', {
            offerings: once,
            prerequisites: [{ need: 1, units: ['AAA1…'] }],
            corequisites: [{ need: 1, units: ['AAA1100'] }],
          }),
          rawUnit('UUU2002', {
            prerequisites: [{ need: 1, units: ['AAA1…'] }],
          })
        ),
      ]
    ),
    [
      'a corequisite that names one of many alike units',
      goalOf('WWW3001'),
      catalogueOf(
        ...Array.from({ length: 100 }, (_, i) => rawUnit(`AAA${1000 + i}`)),
        rawUnit('WWW3001', {
          offerings: once,
          prerequisites: [{ need: 1, units: ['AAA1…'] }],
          corequisites: [{ need: 1, units: ['AAA1099', 'AAA1…'] }],
        })
      ),
    ],
    // One of 91 has a rule that cannot be read, so it is the only one that may
    // still be possible
    ...(['prerequisites', 'corequisites'] as const).map(
      (kind): [string, Goal, Catalogue] => [
        `one unclear rule among many units, ${kind}`,
        goalOf('WWW3001', { campuses: ['Clayton'] }),
        catalogueOf(
          rawUnit('BBB1001', {
            offerings: { 'First semester': ['Malaysia'] },
          }),
          ...Array.from({ length: 90 }, (_, i) =>
            rawUnit(`AAA${1000 + i}`, {
              [kind]: [{ need: 1, units: ['BBB1001'] }],
            })
          ),
          rawUnit('AAA1999', {
            [kind]: [{ need: 1, units: ['BBB1001', '?'] }],
          }),
          rawUnit('WWW3001', { prerequisites: [{ need: 1, units: ['AAA1…'] }] })
        ),
      ]
    ),
  ];
  for (const [name, goal, catalogue] of lookalikes)
    it(`finds a plan with ${name}`, () => {
      const result = autoPlan(goal, catalogue, NO_LIMIT);
      if (result.status !== 'found') return fail(result.status);
      expect(check(result.placements, goal, catalogue).errors).toBe(0);
    });

  it('pulls in prerequisites and evens out the semesters', () => {
    const catalogue = catalogueOf(
      ...['AAA1001', 'BBB1001', 'BBB1002', 'BBB1003', 'BBB1004', 'BBB1005'].map(
        (code) => rawUnit(code)
      ),
      rawUnit('AAA2001', { prerequisites: [{ need: 1, units: ['AAA1001'] }] })
    );
    const result = autoPlan(
      goalOf(
        'AAA2001 BBB1001 BBB1002 BBB1003 BBB1004 BBB1005'.concat(' ', ELECTIVE)
      ),
      catalogue,
      NO_LIMIT
    );
    if (result.status !== 'found') return fail(result.status);
    expect(result.proven).toBeTrue();
    const count = (key: string) =>
      result.placements.filter(({ slot }) => slot.key === key).length;
    expect([count('2027S1'), count('2027S2')]).toEqual([4, 4]);
    expect(result.placements).toContain(
      jasmine.objectContaining({ code: 'AAA1001' })
    );
  });

  it('sees at once that a degree is one unit too long', () => {
    const codes = Array.from({ length: 33 }, (_, i) => `AAA${1000 + i}`);
    const catalogue = catalogueOf(...codes.map((code) => rawUnit(code)));
    const goal = goalOf(codes.join(' '), { years: 4 });
    const start = performance.now();
    expect(autoPlan(goal, catalogue)).toEqual({
      status: 'impossible',
      conflict: ['limit'],
    });
    expect(performance.now() - start).toBeLessThan(2000);
  });

  it('offers only fixes that work', () => {
    const catalogue = catalogueOf(
      rawUnit('AAA1001', { offerings: { 'Second semester': ['Clayton'] } }),
      rawUnit('AAA2001', {
        offerings: { 'Second semester': ['Clayton'] },
        prerequisites: [{ need: 1, units: ['AAA1001'] }],
      })
    );
    const goal = goalOf('AAA2001');
    // Two of them after one another need a third year
    expect(
      findFixes(
        goalOf('AAA3001'),
        catalogueOf(
          ...['AAA1001', 'AAA2001', 'AAA3001'].map((code, i, codes) =>
            rawUnit(code, {
              offerings: { 'Second semester': ['Clayton'] },
              prerequisites: i ? [{ need: 1, units: [codes[i - 1]] }] : [],
            })
          )
        ),
        []
      )
    ).toEqual([{ kind: 'years', years: 3 }]);
    const result = autoPlan(goal, catalogue, NO_LIMIT);
    if (result.status !== 'impossible') return fail(result.status);
    const fixes = findFixes(goal, catalogue, result.conflict);
    expect(fixes).toEqual([
      { kind: 'years', years: 2 },
      { kind: 'drop', code: 'AAA2001' },
    ]);
    for (const fix of fixes)
      expect(autoPlan(applyFix(goal, fix), catalogue).status).toBe('found');
  });

  const three = ['AAA1001', 'AAA1002', 'AAA1003'];
  const suggestions: [Fix, Goal, Catalogue][] = [
    [
      { kind: 'open', open: ['S1', 'S2', 'SSB', 'WS', 'SSA'] },
      goalOf(three.join(' '), { limit: 6 }),
      catalogueOf(
        ...three.map((code) =>
          rawUnit(code, {
            offerings: {
              'First semester': ['Clayton'],
              'Second semester': ['Clayton'],
              'Winter semester': ['Clayton'],
            },
          })
        )
      ),
    ],
    [
      { kind: 'limit', limit: 12 },
      goalOf(three.join(' '), { limit: 6 }),
      catalogueOf(...three.map((code) => rawUnit(code))),
    ],
    [
      { kind: 'campuses' },
      goalOf('AAA1001', { campuses: ['Malaysia'] }),
      catalogueOf(rawUnit('AAA1001')),
    ],
    [
      { kind: 'unlock' },
      goalOf('AAA1001', { locked: place({ '2027S1': 'AAA2001' }) }),
      catalogueOf(
        rawUnit('AAA1001'),
        rawUnit('AAA2001', { prerequisites: [{ need: 1, units: ['AAA1001'] }] })
      ),
    ],
  ];
  for (const [fix, goal, catalogue] of suggestions)
    it(`suggests to change: ${fix.kind}`, () => {
      const result = autoPlan(goal, catalogue, NO_LIMIT);
      if (result.status !== 'impossible') return fail(result.status);
      expect(findFixes(goal, catalogue, result.conflict)).toContain(fix);
      const fixed = autoPlan(applyFix(goal, fix), catalogue, NO_LIMIT);
      if (fixed.status !== 'found') return fail(fixed.status);
      expect(fixed.placements.map(({ code }) => code).sort()).toEqual(
        [...goal.wanted, ...goal.locked.map(({ code }) => code)].sort()
      );
    });
});
