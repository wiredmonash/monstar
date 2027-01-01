import { dateOf, isWeekday, minuteOf } from './days';
import { ClassTime } from './free-time.types';

const MIDNIGHT = 24 * 60;
const UNIT_CODE = /^[A-Z]{3}\d{4}/;

const valueOf = (event: string, name: string) =>
  event.match(new RegExp(`^${name}(?:;[^:\\n]*)?:(.*)$`, 'm'))?.[1] ?? '';

const textOf = (event: string, name: string) =>
  valueOf(event, name).replace(/\\n/gi, ' ').replace(/\\(.)/g, '$1').trim();

function timeOf(value: string) {
  const parts = value.match(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)\d\d(Z?)$/);
  if (!parts) throw new Error(`Not a time: ${value}`);
  const [year, month, day, hour, minute] = parts.slice(1).map(Number);
  const time = parts[6]
    ? new Date(Date.UTC(year, month - 1, day, hour, minute))
    : new Date(year, month - 1, day, hour, minute);
  return { date: dateOf(time), minute: minuteOf(time) };
}

export function readCalendar(calendar: string): ClassTime[] {
  const events = calendar
    .replace(/\r?\n[ \t]/g, '')
    .matchAll(/BEGIN:VEVENT([\s\S]*?)END:VEVENT/g);
  return Array.from(events, ([, event]) => event)
    .filter((event) => !/^\d{8}$/.test(valueOf(event, 'DTSTART')))
    .map((event) => {
      if (valueOf(event, 'RRULE')) throw new Error('Repeated classes');
      const start = timeOf(valueOf(event, 'DTSTART'));
      const end = timeOf(valueOf(event, 'DTEND'));
      const [, name, type = ''] =
        textOf(event, 'SUMMARY').match(/^(.*?)(?:,\s*([^,]*))?$/) ?? [];
      const [code] = textOf(event, 'DESCRIPTION').match(UNIT_CODE) ??
        name.match(UNIT_CODE) ?? [name];
      return {
        code,
        type: type.replace(/-[A-Z0-9]+$/, ''),
        date: start.date,
        from: start.minute,
        to: end.date === start.date ? end.minute : MIDNIGHT,
      };
    })
    .filter(({ date }) => isWeekday(date));
}
