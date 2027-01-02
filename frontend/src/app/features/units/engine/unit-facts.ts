import { shortPeriodNames } from '../unit-card/teaching-periods';
import { IUnitDeeplyPopulated } from '../unit.schema';
import { taskFrom } from './tasks';
import { Task } from './tasks.types';
import { Fact, FactPart } from './unit-facts.types';

const UNIT_CODE = /([A-Z]{3}\d{4})/;

const list = new Intl.ListFormat('en-AU');

export const tasksOf = ({ assessments = [] }: IUnitDeeplyPopulated): Task[] => {
  const tasks = assessments.map(taskFrom).sort((a, b) => b.weight - a.weight);
  const total = tasks.reduce((sum, { weight }) => sum + weight, 0);
  return Math.round(total) === 100 ? tasks : [];
};

const withLinks = (text: string, linked: string[] = []): FactPart[] =>
  text
    .split(UNIT_CODE)
    .filter(Boolean)
    .map((part) =>
      linked.includes(part.toLowerCase())
        ? { text: part, is: 'unit' }
        : { text: part }
    );

const placesOf = ({
  offerings,
  handbookYear,
}: IUnitDeeplyPopulated): FactPart[][] => {
  if (!offerings?.length) return [[{ text: `Not taught in ${handbookYear}` }]];

  const campuses = [...new Set(offerings.map(({ location }) => location))];
  return campuses.map((campus) => {
    const here = offerings.filter(({ location }) => location === campus);
    const periods = shortPeriodNames(here).join(', ').replaceAll('MI ', '');
    return [{ text: campus, is: 'campus' }, { text: ` ${periods}` }];
  });
};

const prerequisitesOf = ({ requisites }: IUnitDeeplyPopulated): string[] => {
  const groups = requisites.prerequisites.map(({ NumReq = 1, units, rule }) => {
    if (rule) return rule;
    const codes = [...new Set(units)];
    const text = codes.join(' ');
    if (NumReq === 1) return codes.length === 1 ? text : `One of ${text}`;
    const areAllNeeded = NumReq === codes.length && !text.includes('…');
    return `${areAllNeeded ? 'All' : NumReq} of ${text}`;
  });
  return requisites.cpRequired
    ? [...groups, `${requisites.cpRequired} credit points`]
    : groups;
};

export const factsOf = (unit: IUnitDeeplyPopulated): Fact[] => {
  const { classes = [], knownPrerequisites, leadsTo = [] } = unit;
  const hours = classes.map(
    ({ type, hours }) => `${hours} h of ${type.toLowerCase()}`
  );
  const facts: Fact[] = [
    {
      label: 'Classes',
      lines: hours.length ? [[{ text: `${list.format(hours)} in total` }]] : [],
    },
    { label: 'Runs in', lines: placesOf(unit) },
    {
      label: 'Prerequisites',
      lines: prerequisitesOf(unit).map((text) =>
        withLinks(text, knownPrerequisites)
      ),
    },
    {
      label: 'Leads to',
      lines: leadsTo.length
        ? [withLinks(leadsTo.join(' ').toUpperCase(), leadsTo)]
        : [],
    },
  ];
  return facts.filter(({ lines }) => lines.length);
};
