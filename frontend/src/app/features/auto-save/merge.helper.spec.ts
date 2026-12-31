import { mergeLists, same } from './merge.helper';

interface Item {
  id: number;
  key: string;
  value: number;
}
const item = (key: string, value: number, id = 1): Item => ({ id, key, value });

const merge = (
  base: Item[],
  mine: Item[],
  theirs: Item[],
  prefer?: 'mine' | 'theirs'
) =>
  mergeLists({
    base,
    mine,
    theirs,
    prefer,
    keyOf: ({ key }) => key,
    contentOf: ({ value }) => value,
  });

describe('mergeLists', () => {
  const [a, b, c] = [item('a', 1), item('b', 1), item('c', 1)];

  it('keeps what either side changed, added or removed', () => {
    const { items, clashes } = merge(
      [a, b, c],
      [item('a', 2), b, c, item('mine', 1)],
      [a, item('b', 2), item('theirs', 1)]
    );
    expect(items.map(({ key, value }) => [key, value])).toEqual([
      ['a', 2],
      ['b', 2],
      ['mine', 1],
      ['theirs', 1],
    ]);
    expect(clashes).toEqual([]);
  });

  it('names what both sides changed, and takes the side it is told to', () => {
    const [mine, theirs] = [[item('a', 2)], [item('a', 3)]];
    expect(merge([a], mine, theirs)).toEqual({ items: mine, clashes: ['a'] });
    expect(merge([a], mine, theirs, 'theirs').items).toEqual(theirs);
    expect(merge([], mine, theirs).clashes).toEqual(['a']);
  });

  it('does not lose an edit because the other side removed the item', () => {
    const edited = item('a', 2);
    expect(merge([a], [edited], [])).toEqual({ items: [edited], clashes: [] });
    expect(merge([a], [], [edited])).toEqual({ items: [edited], clashes: [] });
  });

  it('is not misled by local ids', () => {
    const { items, clashes } = merge([], [item('a', 1, 1)], [item('a', 1, 9)]);
    expect(items.length).toBe(1);
    expect(clashes).toEqual([]);
  });

  it('keeps two items with the same key apart', () => {
    const twice = [item('a', 1), item('a', 2)];
    expect(merge(twice, twice, twice).items).toEqual(twice);
    expect(merge([], twice, [item('a', 1)]).items).toEqual(twice);
  });
});

describe('same', () => {
  it('does not mind the order of fields, only of lists', () => {
    expect(same({ a: 1, b: [{ c: 1, d: 2 }] }, { b: [{ d: 2, c: 1 }], a: 1 }))
      .withContext('fields')
      .toBeTrue();
    expect(same([1, 2], [2, 1])).toBeFalse();
    expect(same(null, undefined)).toBeFalse();
  });
});
