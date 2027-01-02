import { IUnitDeeplyPopulated } from '../unit.schema';
import { factsOf, tasksOf } from './unit-facts';

describe('the facts of a unit', () => {
  type Group = IUnitDeeplyPopulated['requisites']['prerequisites'][number];

  const needs = (prerequisites: Group[], cpRequired = 0) => ({
    permission: false,
    prohibitions: [],
    corequisites: [],
    prerequisites,
    cpRequired,
  });
  const unit = (fields: Partial<IUnitDeeplyPopulated>) =>
    ({
      handbookYear: 2027,
      requisites: needs([]),
      ...fields,
    }) as IUnitDeeplyPopulated;
  const offering = (location: string, period: string) => ({
    location,
    period,
    mode: 'On-campus',
    name: '',
  });

  const facts = (fields: Partial<IUnitDeeplyPopulated>) =>
    factsOf(unit(fields)).map(({ label, lines }) => [
      label,
      ...lines.map((line) =>
        line
          .map(({ text, is }) => (is === 'unit' ? `[${text}]` : text))
          .join('')
      ),
    ]);

  it('puts the biggest task first, and lists none that do not add up', () => {
    const weights = (...all: (number | null)[]) =>
      tasksOf(
        unit({
          assessments: all.map((weight) => ({
            name: 'Essay',
            type: 'written',
            weight,
            hurdle: null,
          })),
        })
      ).map(({ weight }) => weight);

    expect(weights(33.3, null, 66.6)).toEqual([66.6, 33.3, 0]);
    expect(weights(60, 50)).toEqual([]);
    expect(weights(null)).toEqual([]);
    expect(tasksOf(unit({}))).toEqual([]);
  });

  it('says how much class there is, where it runs and what it leads to', () => {
    expect(
      facts({
        classes: [
          { type: 'Workshops', hours: 24 },
          { type: 'Applied sessions', hours: 7.5 },
        ],
        offerings: [
          offering('Clayton', 'Second semester'),
          offering('Malaysia', 'First semester'),
          offering('Clayton', 'First semester'),
          offering('Indonesia', 'Monash Indonesia semester 1'),
        ],
        leadsTo: ['fit3171', 'fit3182'],
      })
    ).toEqual([
      ['Classes', '24 h of workshops and 7.5 h of applied sessions in total'],
      ['Runs in', 'Clayton Sem 1, Sem 2', 'Malaysia Sem 1', 'Indonesia Sem 1'],
      ['Leads to', '[FIT3171] [FIT3182]'],
    ]);
  });

  it('writes prerequisites as they count, and links the ones with a page', () => {
    const [, prerequisites] = facts({
      requisites: needs(
        [
          { NumReq: 1, units: ['FIT1045'] },
          { NumReq: 1, units: ['FIT1045', 'FIT1048', 'FIT1045'] },
          { NumReq: 2, units: ['FIT1045', 'MAT1830'] },
          { NumReq: 2, units: ['FIT1045', 'MAT1830', 'MTH1030'] },
          { NumReq: 2, units: ['ATS1…', 'AMU1…'] },
          {
            NumReq: 1,
            units: ['FIT1045', 'ENG1013', 'ENG1014'],
            rule: 'FIT1045 or (ENG1013 and ENG1014)',
          },
        ],
        72
      ),
      knownPrerequisites: ['fit1045', 'mat1830', 'eng1013'],
    });

    expect(prerequisites).toEqual([
      'Prerequisites',
      '[FIT1045]',
      'One of [FIT1045] FIT1048',
      'All of [FIT1045] [MAT1830]',
      '2 of [FIT1045] [MAT1830] MTH1030',
      '2 of ATS1… AMU1…',
      '[FIT1045] or ([ENG1013] and ENG1014)',
      '72 credit points',
    ]);
  });

  it('says so when a unit is not taught, and leaves out what is not known', () => {
    expect(facts({})).toEqual([['Runs in', 'Not taught in 2027']]);
  });
});
