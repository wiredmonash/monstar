import {
  addDays,
  dateOf,
  daysBetween,
  isWeekday,
  minuteOf,
  weekdayOf,
} from './days';
import { BusyTimes, GroupDay, NextFree, Span } from './free-time.types';
import { union } from './timetable';

export const OPENS = 8 * 60;
export const CLOSES = 18 * 60;
const LEAST_FREE = 60;
const LEAST_LEFT = 30;

function gaps(busy: Span[], from: number): Span[] {
  const free: Span[] = [];
  for (const [start, end] of [...union(busy), [CLOSES, CLOSES]]) {
    const to = Math.min(start, CLOSES);
    if (to - from >= LEAST_FREE) free.push([from, to]);
    from = Math.max(from, end);
  }
  return free;
}

function busyOn(times: BusyTimes | null, date: string): Span[] | null {
  if (!times || (times.until !== null && date > times.until)) return null;
  const { busy } = times;
  return union([...(busy[date] ?? []), ...(busy[weekdayOf(date)] ?? [])]);
}

function firstDay(members: (BusyTimes | null)[], today: string) {
  const days = members.flatMap((times) => Object.keys(times?.busy ?? {}));
  if (days.some((day) => day.length === 1)) return today;
  const [first = today] = days.filter((day) => day >= today).sort();
  return daysBetween(today, first) < 7 ? today : first;
}

function groupDay(members: (BusyTimes | null)[], date: string): GroupDay {
  const busy = members.map((times) => busyOn(times, date));
  const starts = busy.flatMap((spans) => (spans ?? []).map(([from]) => from));
  const first = Math.max(OPENS, Math.min(...starts, CLOSES));
  const from = starts.length > 0 ? first : OPENS;
  const freeWithout = (left: number | null): Span[] => {
    const others = busy.filter((_, i) => i !== left);
    return others.every((spans) => spans !== null)
      ? gaps(others.flat(), from)
      : [];
  };

  const free = freeWithout(null);
  if (free.length > 0 || members.length < 3)
    return { date, busy, free, most: null };
  const [most = null] = members
    .flatMap((_, without) =>
      freeWithout(without).map((span) => ({ span, without }))
    )
    .sort(
      ({ span: a }, { span: b }) => b[1] - b[0] - (a[1] - a[0]) || a[0] - b[0]
    );
  return { date, busy, free, most };
}

export function groupWeek(
  members: (BusyTimes | null)[],
  today: string
): GroupDay[] {
  const first = firstDay(members, today);
  return Array.from({ length: 7 }, (_, i) => addDays(first, i))
    .filter(isWeekday)
    .map((date) => groupDay(members, date));
}

export function nextFree(week: GroupDay[], time: Date): NextFree | null {
  const today = dateOf(time);
  const minute = minuteOf(time);
  const isOver = (date: string, [, to]: Span) =>
    date === today && to - minute < LEAST_LEFT;
  for (const { date, free } of week) {
    const span = free.find((other) => !isOver(date, other));
    const now = !!span && date === today && span[0] <= minute;
    if (span) return { date, span, now, without: null };
  }
  for (const { date, most } of week)
    if (most && !isOver(date, most.span)) return { date, now: false, ...most };
  return null;
}
