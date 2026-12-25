/** Which copy wins where both changed the same thing. */
export type Side = 'mine' | 'theirs';

/** JSON that is equal for equal data, whatever order its fields were set in. */
export const textOf = (data: unknown): string =>
  JSON.stringify(data, (_, value: unknown) =>
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))
        )
      : value
  ) ?? '';

export const same = (a: unknown, b: unknown) => textOf(a) === textOf(b);

export interface ListMerge<T> {
  /** What both started from. Empty if they never had anything in common. */
  base: T[];
  mine: T[];
  theirs: T[];
  /** What makes two items the same one, such as a unit code. */
  keyOf: (item: T) => string;
  /** What to compare, if not all of the item. Leave out ids made up locally. */
  contentOf?: (item: T) => unknown;
  prefer?: Side;
}

/**
 * Merges two changed copies of a list. An item only one side changed, added or
 * removed takes that side's version. One that was changed on one side and
 * removed on the other stays. `clashes` has the keys of items that both sides
 * changed in different ways: these are `prefer`'s, or else mine.
 */
export function mergeLists<T>({
  base,
  mine,
  theirs,
  keyOf,
  contentOf = (item) => item,
  prefer,
}: ListMerge<T>): { items: T[]; clashes: string[] } {
  // A list can hold two with the same key, such as a repeated unit
  const byKey = (list: T[]) => {
    const seen = new Map<string, number>();
    return new Map(
      list.map((item) => {
        const key = keyOf(item);
        const count = seen.get(key) ?? 0;
        seen.set(key, count + 1);
        return [`${key}\n${count}`, item] as const;
      })
    );
  };
  const [before, ours, others] = [byKey(base), byKey(mine), byKey(theirs)];
  const equal = (a: T | undefined, b: T | undefined) =>
    a && b ? same(contentOf(a), contentOf(b)) : a === b;

  const items: T[] = [];
  const clashes: string[] = [];
  for (const key of new Set([...ours.keys(), ...others.keys()])) {
    const [old, m, t] = [before.get(key), ours.get(key), others.get(key)];
    let item = m ?? t;
    if (!equal(m, t)) {
      if (equal(m, old)) item = t;
      else if (equal(t, old)) item = m;
      else if (m && t) {
        clashes.push(keyOf(m));
        item = prefer === 'theirs' ? t : m;
      }
    }
    if (item) items.push(item);
  }
  return { items, clashes };
}
