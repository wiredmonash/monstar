import { Fix, Goal } from './engine/auto-plan.types';
import { ELECTIVE } from './engine/catalogue';
import { Catalogue, Group, Unit } from './engine/catalogue.types';
import { periodById } from './engine/periods';
import { Slot } from './engine/periods.types';
import { Issue } from './engine/rules.types';
import { Reason } from './engine/suggest';

/** Short sentences for rules, small enough to fit on a unit card */

export const nameOf = (code: string) => (code === ELECTIVE ? 'Elective' : code);

export const slotName = (slot: Slot) => `${slot.period.label}, ${slot.year}`;

const WORDS = 'no one two three four five six seven eight nine ten'.split(' ');

export const countWord = (count: number) => WORDS[count] ?? String(count);

export const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? '' : 's'}`;

/** "FIT2014 needs one of five maths units" */
export const choiceText = (code: string, need: number, options: string[]) => {
  const areas = new Set(options.map((option) => option.slice(0, 3)));
  const [area] = areas;
  const kind = [...areas].every((each) => each === 'MTH' || each === 'MAT')
    ? 'maths '
    : areas.size === 1
      ? `${area} `
      : '';
  return `${code} needs ${countWord(need)} of ${countWord(options.length)} ${kind}units`;
};

/** The same when some of the others would leave another unit without */
export const swapText = (code: string, count: number) =>
  `You could take ${countWord(count)} other ${count === 1 ? 'unit' : 'units'} instead of ${code}`;

/** What stands on the card of a unit that the auto-planner added */
export const reasonText = (reason?: Reason) => {
  if (!reason) return 'No longer needed';
  return 'credit' in reason
    ? `For ${reason.code}'s ${reason.credit} credit points`
    : `Needed for ${reason.code}`;
};

const SHOWN = 3;

const list = (items: string[], word: string) =>
  items.length < 2
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} ${word} ${items[items.length - 1]}`;

const isOfferedAt = (unit: Unit, campuses: readonly string[]) =>
  [...unit.offerings.values()].some(
    (places) =>
      !campuses.length || places.some((place) => campuses.includes(place))
  );

/** The units of a group a student can still take, those on campus first */
export const optionsOf = (
  group: Group,
  catalogue: Catalogue,
  campuses: readonly string[]
) => {
  const onCampus = (code: string) =>
    isOfferedAt(catalogue.units.get(code)!, campuses);
  const codes = [...group.codes].filter(
    (code) => catalogue.units.get(code)?.gone === false
  );
  return [
    ...codes.filter(onCampus),
    ...group.prefixes.map((prefix) => prefix.padEnd(7, 'x')),
    ...codes.filter((code) => !onCampus(code)),
  ];
};

/** The units of a group that have left the handbook */
export const oldOptionsOf = (group: Group, catalogue: Catalogue) =>
  [...group.codes].filter((code) => catalogue.units.get(code)?.gone !== false);

const describeGroup = (
  group: Group,
  catalogue: Catalogue,
  campuses: readonly string[]
) => {
  const options = optionsOf(group, catalogue, campuses);
  const all = !group.prefixes.length && options.length === group.need;
  const more = options.length - SHOWN;
  const shown = options.slice(0, SHOWN);
  if (!all && more > 0) shown.push(`${more} more`);
  const text = list(shown, all ? 'and' : 'or');
  return all || group.need === 1 ? text : `${group.need} of ${text}`;
};

export const periodNames = (ids: string[]) => {
  const names = ids.map((id) => periodById(id)!.label);
  return names.length > SHOWN
    ? `${names.slice(0, SHOWN).join(', ')} and ${names.length - SHOWN} more`
    : list(names, 'or');
};

const placeNames = (places: readonly string[]) =>
  places.length > SHOWN
    ? `${places.slice(0, SHOWN).join(', ')} and ${places.length - SHOWN} more`
    : list([...places], 'or');

export const issueText = (
  issue: Issue,
  catalogue: Catalogue,
  campuses: readonly string[]
): string => {
  switch (issue.kind) {
    case 'gone':
      return 'No longer in the handbook';
    case 'unknown':
      return 'Not in our handbook data';
    case 'permission':
      return 'Needs permission';
    case 'written':
      return 'Has written rules';
    case 'unoffered':
      return `No ${catalogue.year} offering listed`;
    case 'period':
      return `Only in ${periodNames(issue.periods)}`;
    case 'campus':
      return `Then only at ${placeNames(issue.campuses)}`;
    case 'prohibition':
      return issue.level === 'error'
        ? `Not allowed with ${issue.other}`
        : `May not be allowed with ${issue.other}`;
    case 'credit':
      return `${issue.have} of ${issue.need} credit points before it`;
    case 'prerequisite':
    case 'corequisite': {
      const name =
        issue.kind === 'prerequisite' ? 'Prerequisite' : 'Corequisite';
      if (issue.why === 'gone') {
        const old = oldOptionsOf(issue.group, catalogue);
        const names = list(
          old.length > SHOWN
            ? [...old.slice(0, SHOWN - 1), `${old.length - SHOWN + 1} more`]
            : old,
          'or'
        );
        return names
          ? `Needs ${names}, no longer taught`
          : `${name} no longer taught`;
      }
      if (issue.why === 'unclear') return `${name} not clear in our data`;
      if (issue.why === 'loosened') return `${name} may ask for more`;
      if (issue.late.length >= issue.short) {
        const late = list(issue.late, 'and');
        return issue.why === 'overlap'
          ? `${late} may finish too late`
          : `${late} has to come first`;
      }
      const group = describeGroup(issue.group, catalogue, campuses);
      return issue.kind === 'prerequisite'
        ? `Needs ${group} first`
        : `Needs ${group} with it`;
    }
  }
};

/** A rule named by the auto-planner, as a sentence that stands on its own */
export const ruleText = (
  rule: string,
  goal: Goal,
  catalogue: Catalogue
): string => {
  const [kind, code, extra] = rule.split(':');
  const unit = catalogue.units.get(code);
  switch (kind) {
    case 'limit':
      return `At most ${goal.limit} credit points a semester`;
    case 'lock':
      return `${nameOf(code)} is locked in place`;
    case 'not':
      return `${code} and ${extra} cannot be taken together`;
    case 'credit':
      return `${code} needs ${unit!.cpRequired} credit points before it`;
    case 'offered':
      return unit!.offerings.size
        ? `${code} only runs in ${periodNames([...unit!.offerings.keys()])}`
        : `${code} has no ${catalogue.year} offering`;
    case 'campus':
      return isOfferedAt(unit!, goal.campuses)
        ? `${code} is not always offered at ${placeNames(goal.campuses)}`
        : `${code} is not offered at ${placeNames(goal.campuses)}`;
    default: {
      const prerequisite = kind === 'prerequisite';
      const groups = prerequisite ? unit!.prerequisites : unit!.corequisites;
      const group = describeGroup(
        groups[Number(extra)],
        catalogue,
        goal.campuses
      );
      return `${code} needs ${group} ${prerequisite ? 'before it' : 'with it'}`;
    }
  }
};

export const fixText = (fix: Fix): string => {
  switch (fix.kind) {
    case 'limit':
      return `Allow ${fix.limit} credit points`;
    case 'years':
      return fix.years === 1 ? '1 year' : `Take ${fix.years} years`;
    case 'open':
      return 'Use summer and winter';
    case 'campuses':
      return 'Any campus';
    case 'unlock':
      return 'Unlock units';
    case 'drop':
      return `Leave out ${nameOf(fix.code)}`;
  }
};
