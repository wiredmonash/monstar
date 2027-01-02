import { BusyTimes, Span } from './free-time.types';
import { groupWeek, nextFree } from './group-week';

const monday = '2027-03-01';
const hours = (...spans: [number, number][]): Span[] =>
  spans.map(([from, to]) => [from * 60, to * 60]);
const inHours = (spans: Span[]) =>
  spans.map(([from, to]) => `${from / 60}-${to / 60}`);

const friend = (
  busy: BusyTimes['busy'] = {},
  until: string | null = null
): BusyTimes => ({ name: 'Friend', busy, until });

const freeOn = (members: (BusyTimes | null)[], today = monday) =>
  groupWeek(members, today).map(({ date, free }) => [
    date.slice(5),
    ...inHours(free),
  ]);

describe('groupWeek', () => {
  it('finds when everyone is free, from the first class of the day until six', () => {
    const mia = friend({ [monday]: hours([10, 12], [14, 16]) });
    const sam = friend({ 1: hours([9, 11], [15, 17]), 3: hours([17, 18]) });
    expect(freeOn([mia, sam])).toEqual([
      ['03-01', '12-14', '17-18'],
      ['03-02', '8-18'],
      ['03-03'],
      ['03-04', '8-18'],
      ['03-05', '8-18'],
    ]);
  });

  it('leaves out gaps under an hour, and what lies outside eight to six', () => {
    const mia = friend({ 1: hours([7, 10], [10.5, 12], [13, 17.5]) });
    const sam = friend({ 1: hours([19, 21]) });
    expect(freeOn([mia, sam])[0]).toEqual(['03-01', '12-13']);
    expect(freeOn([sam])[0]).toEqual(['03-01']);
    const early = friend({ 1: hours([6, 7], [12, 18]) });
    expect(freeOn([early])[0]).toEqual(['03-01', '8-12']);
  });

  it('starts today and skips the weekend', () => {
    const days = (today: string) =>
      groupWeek([friend({ 1: hours([9, 10]) })], today).map(({ date }) =>
        date.slice(5)
      );
    const week = ['03-08', '03-09', '03-10', '03-11', '03-12'];
    expect(days('2027-03-04')).toEqual(['03-04', '03-05', ...week.slice(0, 3)]);
    expect(days('2027-03-06')).toEqual(week);
  });

  it('starts with the first classes when they are more than a week away', () => {
    const mia = friend({ '2027-03-03': hours([9, 10]) }, '2027-06-04');
    const sam = friend({ [monday]: hours([9, 10]) }, '2027-06-04');
    const first = (today: string, ...members: BusyTimes[]) =>
      groupWeek(members, today)[0].date;
    expect(first('2027-01-01', mia, sam)).toBe(monday);
    expect(first('2027-02-23', mia, sam)).toBe('2027-02-23');
    const works = friend({ 5: hours([9, 17]) });
    expect(first('2027-01-01', mia, works)).toBe('2027-01-01');
  });

  it('calls nobody free after their last class, or when their times are unreadable', () => {
    const mia = friend();
    const sam = friend({ [monday]: hours([9, 10]) }, '2027-03-02');
    expect(freeOn([mia, sam])).toEqual([
      ['03-01', '10-18'],
      ['03-02', '8-18'],
      ['03-03'],
      ['03-04'],
      ['03-05'],
    ]);
    const week = groupWeek([mia, null, friend({}, '')], monday);
    expect(week[0].busy).toEqual([[], null, null]);
    expect(week[0].free).toEqual([]);
  });

  it('names the one who is missing when no time suits all of three or more', () => {
    const mia = friend({ 1: hours([8, 12], [14, 18]) });
    const sam = friend({ 1: hours([8, 11], [15, 18]) });
    const priya = friend({ 1: hours([12, 15]) });
    const most = (...members: (BusyTimes | null)[]) => {
      const [{ most: found }] = groupWeek(members, monday);
      return found && [...inHours([found.span]), found.without];
    };
    expect(most(mia, sam, priya)).toEqual(['12-14', 2]);
    expect(most(priya, sam, mia)).toEqual(['12-14', 0]);
    expect(most(mia, sam, null)).toEqual(['12-14', 2]);
    expect(most(mia, null, null)).toBeNull();
    expect(most(mia, priya)).toBeNull();
    expect(most(mia, sam, friend())).toBeNull();
  });

  it('suggests the same time to everyone when two times are equally long', () => {
    const mia = friend({ 1: hours([8, 15], [16, 18]) });
    const sam = friend({ 1: hours([8, 12], [13, 15], [16, 18]) });
    const leo = friend({ 1: hours([8, 12], [13, 18]) });
    for (const members of [
      [mia, sam, leo],
      [leo, sam, mia],
      [sam, leo, mia],
    ]) {
      const [{ most }] = groupWeek(members, monday);
      expect(most?.span).toEqual([720, 780]);
      expect(members[most?.without ?? -1]).toBe(mia);
    }
  });
});

describe('nextFree', () => {
  const at = (day: number, hour: number, minute = 0) =>
    new Date(2027, 2, day, hour, minute);
  const week = groupWeek(
    [
      friend({ 1: hours([9, 12], [14, 18]), 2: hours([9, 11]) }),
      friend({ 1: hours([10, 12], [14, 18]), 2: hours([14, 18]) }),
    ],
    monday
  );
  const next = (time: Date) => {
    const found = nextFree(week, time);
    return found && [found.date, ...inHours([found.span]), found.now];
  };

  it('is the next free time in order of date', () => {
    expect(next(at(1, 9))).toEqual([monday, '12-14', false]);
    expect(next(at(1, 15))).toEqual(['2027-03-02', '11-14', false]);
  });

  it('is now while it lasts, until half an hour before its end', () => {
    expect(next(at(1, 12))).toEqual([monday, '12-14', true]);
    expect(next(at(1, 13, 30))).toEqual([monday, '12-14', true]);
    expect(next(at(1, 13, 31))).toEqual(['2027-03-02', '11-14', false]);
  });

  it('names who is missing only when no day suits everyone', () => {
    const all = hours([8, 18]);
    const busy = { 1: all, 2: all, 3: all, 4: all, 5: all };
    const members = [
      friend({ ...busy, 1: hours([8, 12], [14, 18]) }),
      friend(busy),
      friend({ ...busy, 1: hours([8, 12], [14, 18]) }),
    ];
    const found = nextFree(groupWeek(members, monday), at(1, 9));
    expect(found).toEqual({
      date: monday,
      span: [720, 840],
      now: false,
      without: 1,
    });
    expect(nextFree(groupWeek(members, monday), at(1, 13, 40))).toBeNull();
    expect(nextFree(groupWeek([friend(busy)], monday), at(1, 9))).toBeNull();
  });
});
