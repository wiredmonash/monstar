import { dateOf } from './engine/days';
import { NextFree } from './engine/free-time.types';
import { groupWeek, nextFree } from './engine/group-week';
import { dayText, longSpan, timeText } from './engine/time-texts';
import { Group, GroupAnswer, Tone } from './free-time.types';

const list = new Intl.ListFormat('en-AU');

export const listText = (names: string[]) => list.format(names);

function toneOf(next: NextFree | null): Tone {
  if (!next) return 'none';
  if (next.without !== null) return 'most';
  return next.now ? 'now' : 'next';
}

export function answerOf({ members }: Group, now: Date): GroupAnswer {
  const names = members.map(({ times }) => times?.name || 'Someone');
  const week = groupWeek(
    members.map(({ times }) => times),
    dateOf(now)
  );
  const next = nextFree(week, now);
  const called = ['you', ...names.slice(1)];
  const unknown = called.filter((_, i) =>
    week.some(({ busy }) => busy[i] === null)
  );
  const left = next?.without ?? null;
  const without = left === null ? null : called[left];
  return { tone: toneOf(next), next, without, week, names, unknown };
}

export const whenText = (next: NextFree, today: string, now: string) =>
  next.now
    ? `${now}, until ${timeText(next.span[1])}`
    : `${dayText(next.date, today)}, ${longSpan(next.span)}`;
