import { SaveKind } from '@features/auto-save/auto-save.types';
import { mergeLists, same } from '@features/auto-save/merge.helper';
import { Timetable } from './engine/free-time.types';
import { EMPTY_TIMETABLE, readTimetable } from './engine/timetable';

export const TIMETABLE: SaveKind<Timetable> = {
  name: 'timetable',
  read: readTimetable,
  merge(base, mine, theirs) {
    const before = base ?? EMPTY_TIMETABLE;
    const latest = <K extends 'name' | 'link' | 'classes'>(key: K) =>
      (same(mine[key], before[key]) ? theirs : mine)[key];
    const both = (key: 'skipped' | 'hours') =>
      mergeLists({
        base: before[key],
        mine: mine[key],
        theirs: theirs[key],
        keyOf: String,
      }).items;
    const { items: groups } = mergeLists({
      base: before.groups,
      mine: mine.groups,
      theirs: theirs.groups,
      keyOf: ({ id }) => id,
    });
    return {
      data: {
        version: 1,
        name: latest('name'),
        link: latest('link'),
        classes: latest('classes'),
        skipped: both('skipped'),
        hours: both('hours'),
        groups,
      },
      clashes: [],
    };
  },
};
