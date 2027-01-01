import { addDays, weekdayOf } from './days';
import {
  BusyTimes,
  ClassTime,
  OwnDay,
  Span,
  Timetable,
} from './free-time.types';

const DAYS_SHOWN = 28;
export const LONGEST_NAME = 40;
export const WEEKDAYS = [1, 2, 3, 4, 5];

export const EMPTY_TIMETABLE: Timetable = {
  version: 1,
  name: '',
  link: null,
  classes: [],
  skipped: [],
  hours: [],
  groups: [],
};

export function readTimetable(raw: unknown): Timetable {
  const timetable = raw as Timetable | null;
  if (timetable?.version !== 1) throw new Error('Not a timetable');
  return { ...EMPTY_TIMETABLE, ...timetable };
}

const keyOf = ({ code, type, date, from }: ClassTime) =>
  [code, type, weekdayOf(date), from].join(' ');

export const hourKey = (weekday: number, hour: number) => `${weekday}-${hour}`;

const byTime = (a: ClassTime, b: ClassTime) =>
  a.date.localeCompare(b.date) || a.from - b.from;

export function ownWeek(
  { classes, skipped }: Timetable,
  today: string
): OwnDay[] {
  const coming = classes.filter(({ date }) => date >= today).sort(byTime);
  const end = addDays(coming[0]?.date ?? today, DAYS_SHOWN);
  const shown = new Map<string, ClassTime>();
  for (const item of coming)
    if (item.date < end && !shown.has(keyOf(item)))
      shown.set(keyOf(item), item);

  return WEEKDAYS.map((weekday) => {
    const ends: number[] = [];
    const own = [...shown]
      .filter(([, { date }]) => weekdayOf(date) === weekday)
      .sort(([, a], [, b]) => a.from - b.from)
      .map(([key, item]) => {
        const open = ends.findIndex((to) => to <= item.from);
        const lane = open < 0 ? ends.length : open;
        ends[lane] = item.to;
        return { ...item, key, lane, skipped: skipped.includes(key) };
      });
    return { weekday, classes: own, lanes: Math.max(1, ends.length) };
  });
}

export function union(spans: Span[]): Span[] {
  const joined: Span[] = [];
  for (const [from, to] of [...spans].sort(([a], [b]) => a - b)) {
    const last = joined.at(-1);
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else joined.push([from, to]);
  }
  return joined;
}

export function busyTimesOf(timetable: Timetable, today: string): BusyTimes {
  const { name, link, classes, skipped, hours } = timetable;
  const busy: Record<string, Span[]> = {};
  for (const item of classes)
    if (item.date >= today && !skipped.includes(keyOf(item)))
      (busy[item.date] ??= []).push([item.from, item.to]);
  for (const hour of hours) {
    const [weekday, from] = hour.split('-').map(Number);
    (busy[weekday] ??= []).push([from * 60, (from + 1) * 60]);
  }
  for (const day of Object.keys(busy)) busy[day] = union(busy[day]);
  const last = classes.map(({ date }) => date).sort();
  return { name, busy, until: link === null ? null : (last.at(-1) ?? '') };
}

const isSpan = (raw: unknown): raw is Span =>
  Array.isArray(raw) && raw.length === 2 && raw.every(Number.isFinite);

const isRecord = (raw: unknown): raw is Record<string, unknown> =>
  typeof raw === 'object' && raw !== null;

export function readBusyTimes(raw: unknown): BusyTimes {
  const times: Partial<Record<keyof BusyTimes, unknown>> = isRecord(raw)
    ? raw
    : {};
  const { name, busy, until } = times;
  if (typeof name !== 'string' || !isRecord(busy))
    throw new Error('Not busy times');
  return {
    name: name.slice(0, LONGEST_NAME),
    busy: Object.fromEntries(
      Object.entries(busy).map(([day, spans]) => [
        day,
        Array.isArray(spans) ? spans.filter(isSpan) : [],
      ])
    ),
    until: typeof until === 'string' ? until : null,
  };
}
