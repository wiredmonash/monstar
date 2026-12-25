import { ELECTIVE } from './catalogue';
import { periodById, slotOf } from './periods';
import { checkPlan, Plan, relationOf } from './rules';
import { catalogueOf, planOf, rawUnit } from './testing';

const slot = (id: string, year = 2027) => slotOf(year, periodById(id)!);

/** "kind level" of every issue a unit has in the plan */
const issuesOf = (
  code: string,
  plan: Plan,
  catalogue: ReturnType<typeof catalogueOf>
) => {
  const index = plan.placements.findIndex((item) => item.code === code);
  return checkPlan(plan, catalogue).issues[index].map(
    ({ kind, level }) => `${kind} ${level}`
  );
};

describe('relationOf', () => {
  it('orders the teaching periods', () => {
    expect(relationOf(slot('S1'), slot('S2'))).toBe('before');
    expect(relationOf(slot('S2'), slot('S1'))).toBe('after');
    expect(relationOf(slot('S1'), slot('S1'))).toBe('with');
    expect(relationOf(slot('FY'), slot('S2'))).toBe('with');
    expect(relationOf(slot('S2'), slot('FY'))).toBe('during');
    expect(relationOf(slot('WS'), slot('S2'))).toBe('before');
    expect(relationOf(slot('SSA'), slot('S1', 2028))).toBe('before');
  });

  it('does not call an overlap with exams too late', () => {
    expect(relationOf(slot('S1'), slot('WS'))).toBe('nearly');
    expect(relationOf(slot('S2'), slot('SSA'))).toBe('nearly');
  });
});

describe('checkPlan', () => {
  it('wants enough prerequisites from each group, all of them earlier', () => {
    const catalogue = catalogueOf(
      rawUnit('AAA1001'),
      rawUnit('AAA1002'),
      rawUnit('AAA1003'),
      rawUnit('AAA2001', {
        prerequisites: [
          { need: 2, units: ['AAA1001', 'AAA1002', 'AAA1003'] },
          { need: 1, units: ['AAA1003'] },
        ],
      })
    );
    const check = (plan: Plan) => issuesOf('AAA2001', plan, catalogue);

    expect(
      check(planOf({ '2027S1': 'AAA1001 AAA1003', '2027S2': 'AAA2001' }))
    ).toEqual([]);
    expect(
      check(planOf({ '2027S1': 'AAA1001 AAA1002', '2027S2': 'AAA2001' }))
    ).toEqual(['prerequisite error']);
    expect(check(planOf({ '2027S1': 'AAA1001 AAA1003 AAA2001' }))).toEqual([
      'prerequisite error',
      'prerequisite error',
    ]);
    expect(
      check(planOf({ '2027S1': 'AAA2001' }, { done: ['AAA1002', 'AAA1003'] }))
    ).toEqual([]);
  });

  it('names the unit that comes too late', () => {
    const catalogue = catalogueOf(
      rawUnit('AAA1001'),
      rawUnit('AAA2001', { prerequisites: [{ need: 1, units: ['AAA1001'] }] })
    );
    const { issues } = checkPlan(
      planOf({ '2027S1': 'AAA2001', '2027S2': 'AAA1001' }),
      catalogue
    );
    expect(issues[0]).toEqual([
      jasmine.objectContaining({ kind: 'prerequisite', late: ['AAA1001'] }),
    ]);
  });

  it('reads "ATS1…" as any unit starting with ATS1', () => {
    const catalogue = catalogueOf(
      rawUnit('ATS1001'),
      rawUnit('ATS2001'),
      rawUnit('ATS3001', { prerequisites: [{ need: 1, units: ['ATS1…'] }] })
    );
    const after = (codes: string) =>
      issuesOf(
        'ATS3001',
        planOf({ '2027S1': codes, '2027S2': 'ATS3001' }),
        catalogue
      );
    expect(after('ATS1001')).toEqual([]);
    expect(after('ATS2001')).toEqual(['prerequisite error']);
  });

  it('leaves what the data cannot decide to the student', () => {
    const catalogue = catalogueOf(
      rawUnit('AAA1001', { discontinued: true }),
      rawUnit('AAA2001', {
        prerequisites: [{ need: 2, units: ['AAA1001', 'AAA1002'] }],
      }),
      rawUnit('AAA2002', { corequisites: [{ need: 2, units: [''] }] }),
      rawUnit('AAA2003', { permission: true })
    );
    const plan = planOf({ '2027S1': 'AAA2001 AAA2002 AAA2003 AAA9999' });
    expect(issuesOf('AAA2001', plan, catalogue)).toEqual([
      'prerequisite check',
    ]);
    expect(issuesOf('AAA2002', plan, catalogue)).toEqual(['corequisite check']);
    expect(issuesOf('AAA2003', plan, catalogue)).toEqual(['permission check']);
    expect(issuesOf('AAA9999', plan, catalogue)).toEqual(['unknown check']);
    // Someone who passed the old units does meet the rule
    expect(
      issuesOf('AAA2001', { ...plan, done: ['AAA1001', 'AAA1002'] }, catalogue)
    ).toEqual([]);
  });

  it('leaves rules the data only knows of to the student', () => {
    const catalogue = catalogueOf(
      rawUnit('AAA1001'),
      rawUnit('AAA2001', { written: true }),
      rawUnit('AAA2002', {
        prerequisites: [{ need: 1, units: ['AAA1001'], loosened: true }],
      })
    );
    expect(
      issuesOf('AAA2001', planOf({ '2027S1': 'AAA2001' }), catalogue)
    ).toEqual(['written check']);

    // One of its units is needed at least, and may not be enough
    const met = planOf({ '2027S1': 'AAA1001', '2027S2': 'AAA2002' });
    expect(issuesOf('AAA2002', met, catalogue)).toEqual(['prerequisite check']);
    expect(checkPlan(met, catalogue).checks).toBe(1);
    const unmet = planOf({ '2027S1': 'AAA2002' });
    expect(issuesOf('AAA2002', unmet, catalogue)).toEqual([
      'prerequisite error',
    ]);
  });

  it('takes corequisites in the same semester or earlier', () => {
    const catalogue = catalogueOf(
      rawUnit('AAA1001'),
      rawUnit('AAA1002', { corequisites: [{ need: 1, units: ['AAA1001'] }] })
    );
    const check = (bySlot: Record<string, string>) =>
      issuesOf('AAA1002', planOf(bySlot), catalogue);
    expect(check({ '2027S1': 'AAA1001 AAA1002' })).toEqual([]);
    expect(check({ '2027S1': 'AAA1001', '2027S2': 'AAA1002' })).toEqual([]);
    expect(check({ '2027S1': 'AAA1002', '2027S2': 'AAA1001' })).toEqual([
      'corequisite error',
    ]);
  });

  it('blocks a unit after one it prohibits', () => {
    const catalogue = catalogueOf(
      rawUnit('AAA1001'),
      rawUnit('AAA1002', { prohibitions: ['AAA1001'] })
    );
    const first = planOf({ '2027S1': 'AAA1001', '2027S2': 'AAA1002' });
    expect(issuesOf('AAA1002', first, catalogue)).toEqual([
      'prohibition error',
    ]);
    expect(checkPlan(first, catalogue).errors).toBe(1);
    // AAA1001 does not list AAA1002, so taking it second is unclear
    const second = planOf({ '2027S1': 'AAA1002', '2027S2': 'AAA1001' });
    expect(issuesOf('AAA1001', second, catalogue)).toEqual([
      'prohibition check',
    ]);
  });

  it('checks the period, the campus and units without offerings', () => {
    const catalogue = catalogueOf(
      rawUnit('AAA1001', {
        offerings: {
          'First semester': ['Malaysia'],
          'Second semester': ['Clayton', 'Malaysia'],
        },
      }),
      rawUnit('AAA1002', { offerings: undefined }),
      rawUnit('AAA1003', { discontinued: true })
    );
    const check = (code: string, key: string) =>
      issuesOf(
        code,
        planOf({ [key]: code }, { campuses: ['Clayton'] }),
        catalogue
      );
    expect(check('AAA1001', '2027S2')).toEqual([]);
    expect(check('AAA1001', '2027S1')).toEqual(['campus error']);
    expect(check('AAA1001', '2027WS')).toEqual(['period error']);
    expect(check('AAA1002', '2027S1')).toEqual(['unoffered error']);
    expect(check('AAA1002', '2028S1')).toEqual(['unoffered check']);
    expect(check('AAA1003', '2027S1')).toEqual(['gone error']);
  });

  it('counts credit points passed before the unit', () => {
    const catalogue = catalogueOf(
      rawUnit('AAA1001', { creditPoints: 12 }),
      rawUnit('AAA3001', { cpRequired: 18 })
    );
    const check = (bySlot: Record<string, string>, done: string[] = []) =>
      issuesOf('AAA3001', planOf(bySlot, { done }), catalogue);
    const full = { '2027S1': `AAA1001 ${ELECTIVE}`, '2027S2': 'AAA3001' };
    expect(check(full)).toEqual([]);
    expect(check({ '2027S1': 'AAA1001', '2027S2': 'AAA3001' })).toEqual([
      'credit error',
    ]);
    // The data does not say if credit has to be passed or only enrolled in
    expect(check({ '2027S1': `AAA1001 ${ELECTIVE} AAA3001` })).toEqual([
      'credit check',
    ]);
    // Nor how much a unit it does not know is worth
    expect(check({ '2027S1': 'AAA3001' }, ['ZZZ1001'])).toEqual([
      'credit check',
    ]);
  });

  it('adds up the load, with year-long units split over both semesters', () => {
    const catalogue = catalogueOf(
      rawUnit('AAA4001', {
        creditPoints: 24,
        offerings: { 'Full year': ['Clayton'] },
      }),
      rawUnit('AAA1001', { creditPoints: 12 }),
      rawUnit('AAA1002')
    );
    const loads = (bySlot: Record<string, string>, limit: number) =>
      checkPlan(planOf(bySlot, { limit }), catalogue).loads.map(
        ({ term, credits, level }) => `${term} ${credits} ${level ?? 'ok'}`
      );
    const plan = { '2027FY': 'AAA4001', '2027S1': 'AAA1001 AAA1002' };
    expect(loads(plan, 24)).toEqual(['sem1 30 error', 'sem2 12 ok']);
    expect(loads(plan, 30)).toEqual(['sem1 30 check', 'sem2 12 ok']);
    // One unit over the limit has no smaller version to take
    expect(loads({ '2027S1': 'AAA1001' }, 6)).toEqual(['sem1 12 check']);
  });
});
