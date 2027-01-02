import { INewUnit } from '../../unit.schema';
import { EVERY_CAMPUS, rollsOf, takeTwoRollOf, thatFit } from './rolls';

describe('The rolls of new units', () => {
  const unit = (
    unitCode: string,
    offered: string[][],
    more: Partial<INewUnit> = {}
  ): INewUnit => ({
    unitCode,
    name: `Unit ${unitCode}`,
    level: Number(unitCode[3]),
    school: 'Faculty of Arts',
    newIn: 2027,
    offerings: offered.map(([location, period]) => ({ location, period })),
    ...more,
  });
  const LAW = { name: 'Outer space law', school: 'Faculty of Law' };
  const UNITS = [
    unit('law5575', [['Clayton', 'Second semester']], LAW),
    unit(
      'law4575',
      [
        ['Clayton', 'First semester'],
        ['Malaysia', 'Second semester'],
      ],
      LAW
    ),
    unit('ats3000', [['Clayton', 'First semester']]),
    unit('ats2000', [['Clayton', 'First semester (extended)']]),
    unit('ats1000', [['Clayton', 'First semester']]),
    unit('mon2300', [['Prato', 'Winter semester']], {
      school: 'Office of the DVC',
    }),
  ];
  const ANY = { campus: EVERY_CAMPUS, level: [], faculty: [] };

  it('put a unit on every roll it runs in, and mix the faculties', () => {
    const [first, second, other] = rollsOf(UNITS);

    expect(first.tickets.map(({ codes }) => codes)).toEqual([
      ['ats1000'],
      ['ats2000'],
      ['law4575'],
      ['ats3000'],
    ]);
    expect(first.count).toBe(4);
    expect(second.count).toBe(2);
    expect(other.tickets[0].where).toBe('Winter semester, Prato');
    expect(other.tickets[0].faculty.label).toBe('Other');
  });

  it('give units with the same name one ticket', () => {
    const [, second] = rollsOf(UNITS);

    expect(second.tickets.length).toBe(1);
    expect(second.tickets[0].codes).toEqual(['law4575', 'law5575']);
    expect(second.tickets[0].where).toBe('Malaysia, Clayton');
  });

  it('have one board for units with the same name that took over', () => {
    const takeTwo = (...from: string[]) => ({
      newIn: null,
      name: 'Sustainable business and innovation',
      tookOver: { year: 2027, from },
    });
    const roll = takeTwoRollOf([
      unit('msi5810', [['Indonesia', 'Term 3']], takeTwo('bex5810')),
      unit(
        'ens5810',
        [
          ['Caulfield', 'Second semester'],
          ['Caulfield', 'First semester'],
        ],
        takeTwo('bex5810', 'bex5811')
      ),
    ]);

    expect(roll.count).toBe(2);
    expect(roll.tickets.length).toBe(1);
    expect(roll.tickets[0].codes).toEqual(['ens5810', 'msi5810']);
    expect(roll.tickets[0].older).toEqual(['bex5810', 'bex5811']);
    expect(roll.tickets[0].where).toBe(
      'Semester 1 and 2, Term 3, Caulfield, Indonesia'
    );
  });

  it('keep to the picked campus, level and faculty', () => {
    const codes = (change: object) =>
      thatFit(UNITS, { ...ANY, ...change }).map(({ unitCode }) => unitCode);

    expect(codes({ campus: 'Malaysia' })).toEqual(['law4575']);
    expect(codes({ level: ['1', '5'] })).toEqual(['law5575', 'ats1000']);
    expect(codes({ faculty: ['Law'], campus: 'Clayton' })).toEqual([
      'law5575',
      'law4575',
    ]);

    const inMalaysia = thatFit(UNITS, { ...ANY, campus: 'Malaysia' });
    expect(rollsOf(inMalaysia).map(({ count }) => count)).toEqual([0, 1, 0]);
  });
});
