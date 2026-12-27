export type Side = 'mine' | 'theirs';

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
  base: T[];
  mine: T[];
  theirs: T[];
  keyOf: (item: T) => string;
  contentOf?: (item: T) => unknown;
  prefer?: Side;
}

export function mergeLists<T>({
  base,
  mine,
  theirs,
  keyOf,
  contentOf = (item) => item,
  prefer,
}: ListMerge<T>): { items: T[]; clashes: string[] } {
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
