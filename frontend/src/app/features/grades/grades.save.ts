import { mergeLists, same } from '@features/auto-save/merge';
import { SaveKind } from '@features/auto-save/save-kind';
import { GradeRecord, readRecord, RecordUnit } from './engine/grade-record';

/** A unit without the ids, which each device makes up for itself. */
const contentOf = ({ id: _, tasks, ...unit }: RecordUnit) => ({
  ...unit,
  tasks: tasks.map(({ id: _id, ...task }) => task),
});

/** Both devices may have added the same unit, each with an id of its own. */
function pairUp(base: RecordUnit[], mine: RecordUnit[], theirs: RecordUnit[]) {
  const missingIn = (...lists: RecordUnit[][]) => {
    const ids = new Set(lists.flat().map(({ id }) => id));
    return ({ id }: RecordUnit) => !ids.has(id);
  };
  let added = mine.filter(missingIn(base, theirs));
  let left = theirs.filter(missingIn(base, mine));
  const twins = new Map<RecordUnit, RecordUnit>();
  const pair = (alike: (a: RecordUnit, b: RecordUnit) => boolean) => {
    added = added.filter((unit) => {
      const twin = left.find((other) => alike(unit, other));
      if (!twin) return true;
      twins.set(unit, twin);
      left = left.filter((other) => other !== twin);
      return false;
    });
  };
  pair((a, b) => same(contentOf(a), contentOf(b)));
  pair((a, b) => a.code === b.code);
  return mine.map((unit) => ({ ...unit, id: (twins.get(unit) ?? unit).id }));
}

export const GRADES: SaveKind<GradeRecord> = {
  name: 'grades',
  read: readRecord,
  merge(base, mine, theirs, prefer) {
    const before = base?.units ?? [];
    const { items: units, clashes } = mergeLists({
      base: before,
      mine: pairUp(before, mine.units, theirs.units),
      theirs: theirs.units,
      keyOf: ({ id }) => id,
      contentOf,
      prefer,
    });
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
      clashes: clashes.map((id) => units.find((unit) => unit.id === id)!.code),
    };
  },
};
