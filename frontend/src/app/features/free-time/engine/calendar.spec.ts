import { readCalendar } from './calendar';

const event = (...lines: string[]) =>
  ['BEGIN:VEVENT', ...lines, 'END:VEVENT'].join('\r\n');
const calendar = (...events: string[]) =>
  [
    'BEGIN:VCALENDAR',
    'PRODID:-//Example//Allocate Plus//EN',
    'BEGIN:VTIMEZONE',
    'TZID:Australia/Melbourne',
    'BEGIN:STANDARD',
    'DTSTART:20080406T030000',
    'RRULE:FREQ=YEARLY;BYMONTH=4;BYDAY=1SU',
    'END:STANDARD',
    'END:VTIMEZONE',
    ...events,
    'END:VCALENDAR',
    '',
  ].join('\r\n');

const workshop = [
  'DTSTART;TZID=Australia/Melbourne:20270301T100000',
  'DTEND;TZID=Australia/Melbourne:20270301T120000',
  'SUMMARY:FUND ALGOR\\, Workshop-JTU',
  'DESCRIPTION:FIT1008_CL_S1_DAY\\n Workshop',
  'LOCATION:Example room',
];

describe('readCalendar', () => {
  it('reads the unit, the kind of class and the time as it is written', () => {
    expect(readCalendar(calendar(event(...workshop)))).toEqual([
      {
        code: 'FIT1008',
        type: 'Workshop',
        date: '2027-03-01',
        from: 600,
        to: 720,
      },
    ]);
  });

  it('puts long lines together again, whichever line ends it has', () => {
    const [start, end, , ...rest] = workshop;
    const folded = event(
      start,
      end,
      'SUMMARY:FUND ALG\r\n OR\\, Work\r\n\tshop-JTU',
      ...rest
    );
    const expected = readCalendar(calendar(event(...workshop)));
    expect(readCalendar(calendar(folded))).toEqual(expected);
    expect(readCalendar(calendar(folded).replaceAll('\r', ''))).toEqual(
      expected
    );
  });

  it('turns a time in UTC into the time on the clock here', () => {
    const start = new Date(2027, 2, 1, 13, 30);
    const utc = (time: Date) =>
      time.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const [read] = readCalendar(
      calendar(
        event(
          `DTSTART:${utc(start)}`,
          `DTEND:${utc(new Date(2027, 2, 1, 15, 0))}`,
          'SUMMARY:FUND ALGOR\\, Applied-JTU'
        )
      )
    );
    expect(read).toEqual({
      code: 'FUND ALGOR',
      type: 'Applied',
      date: '2027-03-01',
      from: 810,
      to: 900,
    });
  });

  it('keeps a comma in the name of a unit, and does without a kind', () => {
    const summaryOf = (summary: string) => {
      const [{ code, type }] = readCalendar(
        calendar(event(workshop[0], workshop[1], `SUMMARY:${summary}`))
      );
      return { code, type };
    };
    expect(summaryOf('ART\\, MUSIC AND FILM\\, Seminar-JTU')).toEqual({
      code: 'ART, MUSIC AND FILM',
      type: 'Seminar',
    });
    expect(summaryOf('Orientation')).toEqual({ code: 'Orientation', type: '' });
    expect(summaryOf('ENG4702 - Final talk - 01-02 - Day 3')).toEqual({
      code: 'ENG4702',
      type: '',
    });
  });

  it('leaves out weekends and whole days, and ends at midnight', () => {
    const at = (start: string, end: string) =>
      event(`DTSTART${start}`, `DTEND${end}`, 'SUMMARY:A\\, B');
    const read = readCalendar(
      calendar(
        at(':20270306T100000', ':20270306T120000'),
        at(';VALUE=DATE:20270302', ';VALUE=DATE:20270303'),
        at(':20270304T220000', ':20270305T010000')
      )
    );
    expect(read.map(({ date, from, to }) => [date, from, to])).toEqual([
      ['2027-03-04', 1320, 1440],
    ]);
  });

  it('refuses a calendar it would show wrong', () => {
    const repeated = event(...workshop, 'RRULE:FREQ=WEEKLY;COUNT=12');
    expect(() => readCalendar(calendar(repeated))).toThrowError();
    expect(() => readCalendar(calendar(event(workshop[0])))).toThrowError();
  });

  it('finds no classes in an empty calendar', () => {
    expect(readCalendar(calendar())).toEqual([]);
  });
});
