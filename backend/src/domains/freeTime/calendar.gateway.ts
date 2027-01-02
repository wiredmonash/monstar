import {
  Error400BadRequest,
  Error422Unprocessable,
} from '@shared/errors/errors';

const ALLOCATE_PLUS = 'https://my-timetable.monash.edu';
const MOST_WAIT = 8000;

const addressOf = (link: unknown) => {
  const address = String(link).replace(/^webcal:/, 'https:');
  if (!URL.canParse(address) || new URL(address).origin !== ALLOCATE_PLUS)
    throw new Error400BadRequest('This is not a link from Allocate+');
  return address;
};

export const fetchCalendar = async (link: unknown) => {
  const response = await fetch(addressOf(link), {
    redirect: 'manual',
    signal: AbortSignal.timeout(MOST_WAIT),
  });
  const { status } = response;
  if (status >= 500) throw new Error(`Allocate+ answered ${status}`);

  const calendar = await response.text();
  if (!response.ok || !calendar.startsWith('BEGIN:VCALENDAR'))
    throw new Error422Unprocessable(
      `Allocate+ answered ${status} without a calendar`
    );
  return calendar;
};
