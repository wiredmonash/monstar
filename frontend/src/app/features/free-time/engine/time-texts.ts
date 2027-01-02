import { addDays, daysBetween } from './days';
import { Span } from './free-time.types';

const clock = (minute: number) => {
  const hour = Math.floor(minute / 60) % 12 || 12;
  const rest = minute % 60;
  return rest ? `${hour}:${String(rest).padStart(2, '0')}` : `${hour}`;
};

const half = (minute: number) => (minute % 1440 < 720 ? 'am' : 'pm');

export const timeText = (minute: number) => `${clock(minute)} ${half(minute)}`;

export const shortSpan = ([from, to]: Span) => `${clock(from)}–${clock(to)}`;

export const longSpan = ([from, to]: Span) =>
  `${half(from) === half(to) ? clock(from) : timeText(from)} to ${timeText(to)}`;

const format = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T12:00`).toLocaleDateString('en-AU', options);

export const weekdayText = (date: string) => format(date, { weekday: 'short' });

export const dateText = (date: string) =>
  format(date, { day: 'numeric', month: 'short' });

export function dayText(date: string, today: string) {
  if (date === today) return 'Today';
  if (date === addDays(today, 1)) return 'Tomorrow';
  return daysBetween(today, date) < 7
    ? weekdayText(date)
    : `${weekdayText(date)} ${dateText(date)}`;
}

export function agoText(date: string, today: string) {
  const days = daysBetween(date, today);
  if (days < 1) return 'today';
  return days === 1 ? 'yesterday' : `${days} days ago`;
}
