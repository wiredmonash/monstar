import { PLANS, SavedPlans } from './planner.save';

const text = (...codes: string[]) =>
  'v=1&y=2027-3&l=24' + (codes.length ? `&w=${codes.join('.')}` : '');
const [A, B, C] = ['FIT1045', 'FIT1047', 'FIT1008'].map((code) => text(code));

/** Plans written as [id, name, text] */
const saved = (
  active: number,
  ...plans: [number, string, string][]
): SavedPlans => ({
  active,
  plans: plans.map(([id, name, text]) => ({ id, name, text })),
});
const merge = (
  base: SavedPlans | null,
  mine: SavedPlans,
  theirs: SavedPlans
) => {
  const { data, clashes } = PLANS.merge(base, mine, theirs);
  expect(clashes).toEqual([]);
  // The server and this page have to accept what a merge makes
  expect(PLANS.read(data)).toEqual(data);
  return data;
};

describe('Saving plans', () => {
  it('reads what earlier versions of the page wrote', () => {
    const old = saved(1, [0, 'My plan', A], [1, 'New plan', text()]);
    expect(PLANS.read(JSON.parse(JSON.stringify(old)))).toEqual(old);
  });

  it('refuses damaged plans, and keeps the good ones when it repairs', () => {
    const plans = saved(5, [0, 'Good', A], [0, 'Same id', B], [2, 'Bad', 'x']);
    expect(() => PLANS.read(plans)).toThrow();
    expect(PLANS.repair!(plans)).toEqual(saved(0, [0, 'Good', A]));
    for (const raw of [null, 3, {}, { plans: 'none' }])
      expect(() => PLANS.repair!(raw)).toThrow();
  });

  it('has nothing to move while every plan is empty', () => {
    expect(PLANS.isEmpty(PLANS.empty)).toBeTrue();
    expect(PLANS.isEmpty(saved(0, [0, 'My plan', text()]))).toBeTrue();
    expect(PLANS.isEmpty(saved(0, [0, 'My plan', A]))).toBeFalse();
  });

  it('puts the plans of this browser next to those of the account', () => {
    // Both began with a plan 0 called "My plan"
    expect(
      merge(
        null,
        saved(0, [0, 'My plan', A], [1, 'Same', B], [2, 'Empty', text()]),
        saved(4, [0, 'My plan', C], [4, 'Other', B])
      )
    ).toEqual(
      saved(5, [0, 'My plan', C], [4, 'Other', B], [5, 'My plan 2', A])
    );
  });

  it('moves two copies of a plan as two plans', () => {
    expect(
      merge(
        null,
        saved(0, [0, 'My plan', A], [1, 'Copy of My plan', A]),
        saved(0, [0, 'Other', B])
      ).plans.map(({ name }) => name)
    ).toEqual(['Other', 'My plan', 'Copy of My plan']);
  });

  it('takes the change of the device that made one', () => {
    const base = saved(0, [0, 'A', A], [1, 'B', B]);
    expect(
      merge(
        base,
        saved(0, [0, 'A', C], [1, 'B', B]),
        saved(1, [0, 'Renamed', A], [2, 'New', C])
      )
    ).toEqual(saved(0, [0, 'Renamed', C], [2, 'New', C]));
  });

  it('keeps both versions of a plan that both devices changed', () => {
    expect(
      merge(
        saved(0, [0, 'My plan', A]),
        saved(0, [0, 'My plan', B]),
        saved(0, [0, 'My plan', C])
      )
    ).toEqual(saved(0, [0, 'My plan', B], [1, 'My plan 2', C]));
  });

  it('keeps a plan that one device changed and the other deleted', () => {
    const base = saved(0, [0, 'A', A], [1, 'B', B]);
    expect(
      merge(base, saved(0, [0, 'A', A]), saved(1, [0, 'A', A], [1, 'B', C]))
    ).toEqual(saved(1, [0, 'A', A], [1, 'B', C]));
  });

  it('takes a move back, but not what the student changed since', () => {
    const before = saved(0, [0, 'My plan', C]);
    const browser = saved(0, [0, 'My plan', A]);
    const after = merge(null, browser, before);
    expect(after).toEqual(saved(1, [0, 'My plan', C], [1, 'My plan 2', A]));
    const now = saved(1, [0, 'My plan', B], [1, 'My plan 2', A]);
    expect(merge(after, now, before)).toEqual(saved(0, [0, 'My plan', B]));
  });
});
