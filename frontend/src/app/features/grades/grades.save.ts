import { mergeLists } from '@features/saves/merge';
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

/** How the student's marks are saved, and merged when two devices differ. */
export const GRADES: SaveKind<GradeRecord> = {
  name: 'grades',
  browserKey: 'gradeRecord',
  empty: EMPTY_RECORD,
  isEmpty: (record) => record.units.length === 0,
  read: (raw) => readRecord(raw),
  repair: (raw) => readRecord(raw, true),
  merge(base, mine, theirs, prefer) {
    const { items, clashes } = mergeLists({
      base: base?.units ?? [],
      mine: mine.units,
      theirs: theirs.units,
      keyOf: ({ code, name }) => code || name,
      contentOf,
      prefer,
    });
    const units: RecordUnit[] = [];
    for (const unit of items) {
      const taken = units.some(({ id }) => id === unit.id);
      units.push(taken ? { ...unit, id: nextId([...items, ...units]) } : unit);
    }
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
      clashes,
    };
  },
};
