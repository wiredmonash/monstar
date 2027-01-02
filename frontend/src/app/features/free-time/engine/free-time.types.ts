export type Span = [from: number, to: number];

export interface ClassTime {
  code: string;
  type: string;
  date: string;
  from: number;
  to: number;
}

export interface GroupKey {
  id: string;
  key: string;
}

export interface Timetable {
  version: 1;
  name: string;
  link: string | null;
  classes: ClassTime[];
  skipped: string[];
  hours: string[];
  groups: GroupKey[];
}

export interface OwnClass extends ClassTime {
  key: string;
  lane: number;
  skipped: boolean;
}

export interface OwnDay {
  weekday: number;
  classes: OwnClass[];
  lanes: number;
}

export interface BusyTimes {
  name: string;
  busy: Record<string, Span[]>;
  until: string | null;
}

export interface GroupDay {
  date: string;
  busy: (Span[] | null)[];
  free: Span[];
  most: { span: Span; without: number } | null;
}

export interface NextFree {
  date: string;
  span: Span;
  now: boolean;
  without: number | null;
}
