import { mergeLists, same } from '@features/account-sync/merge';
import { SaveKind } from '@features/account-sync/save-kind';
import { GradeRecord, readRecord, RecordUnit } from './engine/grade-record';

/** A unit without the ids, which each device makes up for itself. */
const contentOf = ({ id: _, tasks, ...unit }: RecordUnit) => ({
  ...unit,
  tasks: tasks.map(({ id: _id, ...task }) => task),
});

/**
 * My units, where one that both devices added has the account's id. That is a
 * unit with the same content, or else one with the same code.
 */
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

/** How the student's marks are saved, and merged when two devices differ. */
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
      clashes: clashes.map((id) => units.find((unit) => unit.id === id)!.code),
    };
  },
};
