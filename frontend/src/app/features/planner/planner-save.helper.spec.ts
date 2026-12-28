import { PLANS, SavedPlans } from './planner-save.helper';

const text = (...codes: string[]) =>
  'v=1&y=2027-3&l=24' + (codes.length ? `&w=${codes.join('.')}` : '');
const [A, B, C] = ['FIT1045', 'FIT1047', 'FIT1008'].map((code) => text(code));

/** Plans written as [id, name, text] */
const saved = (
  active: string | null,
  ...plans: [string, string, string][]
): SavedPlans => ({
  active,
  plans: plans.map(([id, name, text]) => ({ id, name, text })),
});
const NONE = saved(null);

const merge = (
  base: SavedPlans | null,
  mine: SavedPlans,
  theirs: SavedPlans
) => {
  const { data, clashes } = PLANS.merge(base, mine, theirs);
  expect(clashes).toEqual([]);
  // The page has to read what a merge makes, and each plan by its own name
  expect(PLANS.read(data)).toEqual(data);
  expect(new Set(data.plans.map(({ name }) => name)).size).toBe(
    data.plans.length
  );
  return data;
};

describe('Saving plans', () => {
  it('reads what it saved, also without plans', () => {
    const plans = saved('b', ['a', 'My plan', A], ['b', 'New plan', text()]);
    for (const data of [plans, NONE])
      expect(PLANS.read(JSON.parse(JSON.stringify(data)))).toEqual(data);
    expect(PLANS.read({ ...plans, active: 'gone' }).active).toBe('a');
  });

  it('refuses damaged plans', () => {
    for (const raw of [
      null,
      3,
      {},
      { plans: 'none' },
      { plans: [{ id: 0, name: 'Old id', text: A }] },
      saved('a', ['a', 'Good', A], ['a', 'Same id', B]),
      saved('a', ['a', 'Good', A], ['b', 'Bad', 'x']),
    ])
      expect(() => PLANS.read(raw)).toThrow();
  });

  describe('from two devices', () => {
    it('keeps the plans that each of them added', () => {
      const base = saved('a', ['a', 'My plan', A]);
      expect(
        merge(
          base,
          saved('b', ['a', 'My plan', A], ['b', 'New plan', B]),
          saved('c', ['a', 'My plan', A], ['c', 'New plan', C])
        )
      ).toEqual(
        saved(
          'b',
          ['a', 'My plan', A],
          ['b', 'New plan', B],
          ['c', 'New plan 2', C]
        )
      );
      // Both made their first plan before either was saved
      expect(
        merge(
          null,
          saved('a', ['a', 'My plan', A]),
          saved('b', ['b', 'My plan', B])
        )
      ).toEqual(saved('a', ['a', 'My plan', A], ['b', 'My plan 2', B]));
    });

    it('takes a plan that both added for one, with the id of the account', () => {
      const base = saved('a', ['a', 'My plan', A]);
      const added = (id: string) =>
        saved(id, ['a', 'My plan', A], [id, 'Shared plan', B]);
      expect(merge(base, added('mine'), added('theirs'))).toEqual(
        added('theirs')
      );
      // A copy is a plan of its own
      expect(
        merge(
          null,
          saved('b', ['a', 'My plan', A], ['b', 'Copy of My plan', A]),
          saved('c', ['c', 'My plan', A])
        )
      ).toEqual(saved('b', ['c', 'My plan', A], ['b', 'Copy of My plan', A]));
    });

    it('takes the change of the one that made it', () => {
      const base = saved('a', ['a', 'A', A], ['b', 'B', B]);
      expect(
        merge(
          base,
          saved('a', ['a', 'A', C], ['b', 'B', B]),
          saved('b', ['a', 'Renamed', A], ['b', 'B', B])
        )
      ).toEqual(saved('b', ['a', 'Renamed', C], ['b', 'B', B]));
    });

    it('keeps both versions of a plan that both changed', () => {
      const { active, plans } = merge(
        saved('a', ['a', 'My plan', A]),
        saved('a', ['a', 'My plan', B]),
        saved('a', ['a', 'My plan', C])
      );
      expect(active).toBe('a');
      expect(plans).toEqual([
        { id: 'a', name: 'My plan', text: B },
        // The server takes no other ids
        {
          id: jasmine.stringMatching(
            /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/
          ),
          name: 'My plan 2',
          text: C,
        },
      ] as never);
    });

    it('deletes a plan that only one of them deleted', () => {
      const base = saved('b', ['a', 'A', A], ['b', 'B', B]);
      const without = saved('a', ['a', 'A', A]);
      expect(merge(base, without, base)).toEqual(without);
      expect(merge(base, base, without)).toEqual(without);
    });

    it('keeps a plan that one deleted and the other changed', () => {
      const base = saved('a', ['a', 'A', A], ['b', 'B', B]);
      const changed = saved('b', ['a', 'A', A], ['b', 'Renamed', B]);
      expect(merge(base, saved('a', ['a', 'A', A]), changed)).toEqual(changed);
      // The new plan does not take the place of the deleted one
      expect(
        merge(base, saved('c', ['a', 'A', A], ['c', 'New plan', C]), changed)
      ).toEqual(
        saved('c', ['a', 'A', A], ['c', 'New plan', C], ['b', 'Renamed', B])
      );
    });

    it('has none left once the last plan is deleted, unless there is a new one', () => {
      const base = saved('a', ['a', 'A', A]);
      expect(merge(base, NONE, base)).toEqual(NONE);
      expect(merge(base, base, NONE)).toEqual(NONE);
      const other = saved('b', ['b', 'B', B]);
      expect(
        merge(base, NONE, saved('b', ['a', 'A', A], ['b', 'B', B]))
      ).toEqual(other);
      expect(merge(null, NONE, other)).toEqual(other);
      expect(merge(null, other, NONE)).toEqual(other);
    });
  });
});
