import { mergeLists, same } from '@features/saves/merge';
import { SaveKind } from '@features/saves/save-kind';
import {
  EMPTY_RECORD,
  GradeRecord,
  nextId,
  readRecord,
  RecordUnit,
} from './engine/grade-record';

/** A unit without the ids, which each device makes up for itself. */
const contentOf = ({ id: _, tasks, ...unit }: RecordUnit) => ({
  ...unit,
  tasks: tasks.map(({ id: _id, ...task }) => task),
});

/**
 * Names the units of all copies, so that the same unit has the same name in
 * each. A repeated unit shares its code with the first try, so units go by the
 * id they had in the base, and new ones by what is in them, then by code.
 */
function pairUp(base: RecordUnit[], mine: RecordUnit[], theirs: RecordUnit[]) {
  const known = (unit: RecordUnit) =>
    base.some(({ id, code }) => id === unit.id && code === unit.code);
  const keyed = (list: RecordUnit[]) =>
    list.filter(known).map((unit) => ({ key: `${unit.id}`, unit }));
  const [ours, others] = [keyed(mine), keyed(theirs)];

  let left = theirs.filter((unit) => !known(unit));
  let added = mine.filter((unit) => !known(unit));
  let count = 0;
  const pair = (alike: (a: RecordUnit, b: RecordUnit) => boolean) => {
    added = added.filter((unit) => {
      const twin = left.find((other) => alike(unit, other));
      if (!twin) return true;
      const key = `new ${++count}`;
      ours.push({ key, unit });
      others.push({ key, unit: twin });
      left = left.filter((other) => other !== twin);
      return false;
    });
  };
  pair((a, b) => same(contentOf(a), contentOf(b)));
  pair((a, b) => a.code === b.code);
  for (const unit of added) ours.push({ key: `new ${++count}`, unit });
  for (const unit of left) others.push({ key: `new ${++count}`, unit });
  const inOrder = (list: RecordUnit[], items: typeof ours) =>
    list.map((unit) => items.find((item) => item.unit === unit)!);
  return {
    base: keyed(base),
    mine: inOrder(mine, ours),
    theirs: inOrder(theirs, others),
  };
}

/** How the student's marks are saved, and merged when two devices differ. */
export const GRADES: SaveKind<GradeRecord> = {
  name: 'grades',
  browserKey: 'gradeRecord',
  empty: EMPTY_RECORD,
  isEmpty: (record) => record.units.length === 0,
  read: (raw) => readRecord(raw),
  repair: (raw) => readRecord(raw, true),
  merge(base, mine, theirs, prefer) {
    const lists = pairUp(base?.units ?? [], mine.units, theirs.units);
    const { items, clashes } = mergeLists({
      ...lists,
      keyOf: ({ key }) => key,
      contentOf: ({ unit }) => contentOf(unit),
      prefer,
    });
    // The account's ids stay, since other devices know its units by them
    const ids = new Map(lists.theirs.map(({ key, unit }) => [key, unit.id]));
    const taken = new Set(ids.values());
    let next = nextId([...mine.units, ...theirs.units]);
    const units = items.map(({ key, unit }) => {
      const id = ids.get(key) ?? (taken.has(unit.id) ? next++ : unit.id);
      return { ...unit, id };
    });
    // With nothing in common, the settings of the account stay
    const setting = <K extends 'targetWam' | 'laterUnits' | 'malaysia'>(
      key: K
    ) => (base && mine[key] !== base[key] ? mine : theirs)[key];
    return {
      data: {
        version: 1,
        units,
        targetWam: setting('targetWam'),
        laterUnits: setting('laterUnits'),
        malaysia: setting('malaysia'),
      },
      clashes: clashes.map(
        (name) => lists.mine.find(({ key }) => key === name)!.unit.code
      ),
    };
  },
};
