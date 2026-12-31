import { Place, Role } from '../jobs.types';
import { noticeboard } from './noticeboard';

const place = (
  name: string,
  opens: Place['opens'],
  ...roles: Role[]
): Place => ({
  name,
  kind: 'student-teams',
  about: '',
  link: '',
  campus: '',
  opens,
  roles,
});

const titlesAndNames = (...board: Parameters<typeof noticeboard>) =>
  noticeboard(...board).map(({ title, flyers }) => [
    title,
    ...flyers.map((flyer) => flyer.place.name),
  ]);

describe('noticeboard', () => {
  const rover = place('Rover', 'July', {
    name: 'Software',
    skill: 'Coding',
    closes: '2027-02-15',
  });

  it('keeps a role open through its closing date', () => {
    expect(titlesAndNames([rover], null, '2027-02-15')).toEqual([
      ['Open now', 'Rover'],
    ]);
    expect(titlesAndNames([rover], null, '2027-02-16')).toEqual([
      ['Opens in July', 'Rover'],
    ]);
  });

  it('stops trusting an opening without a closing date after 60 days', () => {
    const drones = place('Drones', 'O-Week', {
      name: 'Marketing',
      skill: 'Design',
      seenOpen: '2026-12-31',
    });

    expect(titlesAndNames([drones], null, '2027-03-01')).toEqual([
      ['Open now', 'Drones'],
    ]);
    expect(titlesAndNames([drones], null, '2027-03-02')).toEqual([
      ['Opens around O-Week', 'Drones'],
    ]);
  });

  it('puts the next closing date first', () => {
    const shop = place('Shop', 'any time', { name: 'Till', skill: 'People' });
    const club = place(
      'Club',
      'no set time',
      { name: 'Events', skill: 'People', closes: '2027-03-31' },
      { name: 'Treasurer', skill: 'Money', closes: '2027-01-29' }
    );

    const [open] = noticeboard([shop, rover, club], null, '2026-12-31');
    expect(
      open.flyers.map((flyer) => [flyer.place.name, flyer.closes])
    ).toEqual([
      ['Club', '2027-01-29'],
      ['Rover', '2027-02-15'],
      ['Shop', undefined],
    ]);
  });

  it('only counts a place as open for a skill it is taking', () => {
    const drones = place(
      'Drones',
      'O-Week',
      { name: 'Marketing', skill: 'Design', closes: '2027-01-29' },
      { name: 'Avionics', skill: 'Electronics' }
    );

    expect(titlesAndNames([drones], 'Design', '2026-12-31')).toEqual([
      ['Open now', 'Drones'],
    ]);
    const [season] = noticeboard([drones], 'Electronics', '2026-12-31');
    expect(season.title).toBe('Opens around O-Week');
    expect(season.flyers[0].openRoles.map((role) => role.name)).toEqual([
      'Marketing',
    ]);
  });

  it('explains faded tabs only while there are some', () => {
    const shop = place('Shop', 'any time', { name: 'Till', skill: 'People' });
    const drones = place(
      'Drones',
      'O-Week',
      { name: 'Marketing', skill: 'Design', closes: '2027-01-29' },
      { name: 'Avionics', skill: 'Electronics' }
    );
    const note = (today: string) =>
      noticeboard([shop, drones], null, today)[0].note;

    expect(note('2027-01-29')).toContain('Faded tabs');
    expect(note('2027-01-30')).toBe('');
  });

  it('shows the season that comes next first', () => {
    const july = place('Forge', 'July');
    const oWeek = place('Rockets', 'O-Week');
    const oWeekFirst = [
      ['Opens around O-Week', 'Rockets'],
      ['Opens in July', 'Forge'],
    ];

    expect(titlesAndNames([july, oWeek], null, '2027-03-31')).toEqual(
      oWeekFirst
    );
    expect(titlesAndNames([july, oWeek], null, '2027-04-01')).toEqual(
      [...oWeekFirst].reverse()
    );
    expect(titlesAndNames([july, oWeek], null, '2027-09-01')).toEqual(
      oWeekFirst
    );
  });
});
