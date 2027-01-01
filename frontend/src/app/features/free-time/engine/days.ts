const noon = (date: string) => new Date(`${date}T12:00`);

export const dateOf = (time: Date) =>
  [time.getFullYear(), time.getMonth() + 1, time.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-');

export const minuteOf = (time: Date) =>
  time.getHours() * 60 + time.getMinutes();

export const weekdayOf = (date: string) => noon(date).getDay();

export const isWeekday = (date: string) => ![0, 6].includes(weekdayOf(date));

export function addDays(date: string, days: number) {
  const time = noon(date);
  time.setDate(time.getDate() + days);
  return dateOf(time);
}

export const daysBetween = (from: string, to: string) =>
  Math.round((noon(to).getTime() - noon(from).getTime()) / 86_400_000);
