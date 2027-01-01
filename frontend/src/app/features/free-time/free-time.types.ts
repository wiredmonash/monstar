import { BusyTimes, GroupDay, NextFree } from './engine/free-time.types';

export interface GroupTitle {
  name: string;
  from: string;
}

export interface GroupMember {
  me: boolean;
  checkedAt: string;
  times: BusyTimes | null;
}

export interface Group {
  id: string;
  key: string;
  title: GroupTitle | null;
  members: GroupMember[];
}

export type Tone = 'now' | 'next' | 'most' | 'none';

export interface GroupAnswer {
  tone: Tone;
  next: NextFree | null;
  without: string | null;
  week: GroupDay[];
  names: string[];
  unknown: string[];
}

export type Invite = (GroupTitle & { full: boolean }) | 'gone' | 'cut off';

export type LinkProblem =
  | 'wrong'
  | 'old'
  | 'dead'
  | 'unreadable'
  | 'unreached';
