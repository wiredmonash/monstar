import { ClassTime, Timetable } from './free-time.types';
import {
  busyTimesOf,
  EMPTY_TIMETABLE,
  ownWeek,
  readBusyTimes,
  readTimetable,
} from './timetable';

const today = '2027-03-01';
const link = 'https://my-timetable.monash.edu/example';

const classAt = (
  date: string,
  from: number,
  to: number,
  code = 'FIT2004',
  type = 'Workshop'
): ClassTime => ({ code, type, date, from: from * 60, to: to * 60 });

const timetable = (change: Partial<Timetable>): Timetable => ({
  ...EMPTY_TIMETABLE,
  name: 'Mia',
  ...change,
});

describe('ownWeek', () => {
  const week = (change: Partial<Timetable>, day = today) =>
    ownWeek(timetable(change), day).map(({ classes, lanes }) => ({
      lanes,
      classes: classes.map(({ code, from, lane, skipped }) =>
        [code, from / 60, lane, skipped].join(' ')
      ),
    }));
  const free = { lanes: 1, classes: [] };

  it('shows each class once, also one that starts later in the semester', () => {
    const classes = [
      classAt('2027-03-08', 10, 12),
      classAt('2027-03-01', 10, 12),
      classAt('2027-03-16', 9, 11, 'FIT2099'),
      classAt('2027-02-26', 8, 9, 'OLD1000'),
      classAt('2027-07-26', 10, 12, 'FIT3155'),
    ];
    expect(week({ classes })).toEqual([
      { lanes: 1, classes: ['FIT2004 10 0 false'] },
      { lanes: 1, classes: ['FIT2099 9 0 false'] },
      free,
      free,
      free,
    ]);
    expect(week({ classes }, '2027-06-20')[0].classes).toEqual([
      'FIT3155 10 0 false',
    ]);
  });

  it('puts classes at the same time next to each other', () => {
    const classes = [
      classAt('2027-03-01', 9, 11, 'AAA1000'),
      classAt('2027-03-01', 10, 12, 'BBB1000'),
      classAt('2027-03-01', 11, 13, 'CCC1000'),
    ];
    expect(week({ classes })[0]).toEqual({
      lanes: 2,
      classes: [
        'AAA1000 9 0 false',
        'BBB1000 10 1 false',
        'CCC1000 11 0 false',
      ],
    });
  });

  it('marks a class that the student skips, every week', () => {
    const classes = [
      classAt('2027-03-01', 10, 12),
      classAt('2027-03-01', 12, 13, 'FIT2004', 'Lecture'),
      classAt('2027-03-08', 10, 12),
    ];
    const [{ classes: shown }] = ownWeek(timetable({ classes }), today);
    const skipped = [shown[0].key];
    expect(week({ classes, skipped })[0].classes).toEqual([
      'FIT2004 10 0 true',
      'FIT2004 12 0 false',
    ]);
    expect(busyTimesOf(timetable({ classes, skipped }), today).busy).toEqual({
      '2027-03-01': [[720, 780]],
    });
  });
});

describe('busyTimesOf', () => {
  it('gives away times only: no unit, no kind of class, no past', () => {
    const times = busyTimesOf(
      timetable({
        link,
        classes: [
          classAt('2027-06-04', 9, 10),
          classAt('2027-02-26', 10, 12),
          classAt('2027-03-02', 12, 14, 'FIT2099'),
          classAt('2027-03-02', 10, 12),
        ],
        hours: ['5-9', '5-10', '5-14'],
        groups: [{ id: 'group', key: 'secret' }],
      }),
      today
    );
    expect(times).toEqual({
      name: 'Mia',
      busy: {
        '2027-03-02': [[600, 840]],
        '2027-06-04': [[540, 600]],
        5: [
          [540, 660],
          [840, 900],
        ],
      },
      until: '2027-06-04',
    });
  });

  it('knows nothing yet when the calendar is empty, but all when added by hand', () => {
    expect(busyTimesOf(timetable({ link }), today).until).toBe('');
    expect(busyTimesOf(timetable({}), today).until).toBeNull();
  });
});

describe('what comes from elsewhere', () => {
  it('reads busy times back as they were shared', () => {
    const times = busyTimesOf(
      timetable({ link, classes: [classAt(today, 10, 12)], hours: ['1-15'] }),
      today
    );
    expect(readBusyTimes(JSON.parse(JSON.stringify(times)))).toEqual(times);
  });

  it('refuses or repairs what is not a list of times', () => {
    for (const wrong of [null, 'text', [], {}, { name: 'Mia' }, { busy: {} }])
      expect(() => readBusyTimes(wrong)).toThrowError();
    const repaired = readBusyTimes({
      name: 'M'.repeat(500),
      busy: { [today]: [[1, 2], [1], ['a', 'b'], null, [3, null]], 1: 'x' },
      until: 7,
    });
    expect(repaired).toEqual({
      name: 'M'.repeat(40),
      busy: { [today]: [[1, 2]], 1: [] },
      until: null,
    });
  });

  it('fills in what an older save does not have, and refuses a newer format', () => {
    expect(readTimetable({ version: 1, name: 'Mia' })).toEqual(timetable({}));
    for (const wrong of [null, {}, { version: 2 }])
      expect(() => readTimetable(wrong)).toThrowError();
  });
});
