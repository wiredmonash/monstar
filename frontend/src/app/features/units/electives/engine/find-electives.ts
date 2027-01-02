import { inOrder, taskFrom } from '../../engine/tasks';
import { IElective } from '../../unit.schema';
import {
  Choices,
  Elective,
  LeftOut,
  Part,
  Sort,
  Time,
  WayBack,
} from '../electives.types';
import { TIMES } from './choices';

const plainName = (name: string) =>
  name
    .replace(/^Office of the DVC.*/, 'Rich Experiences')
    .replace(/^(Faculty|School|Department) of (the )?/, '');

const electiveFrom = (unit: IElective, offeredAs: string[]): Elective => {
  const all = unit.assessments
    .filter(
      ({ offerings }) =>
        !offerings?.length ||
        offerings.some((text) =>
          offeredAs.some((start) => text.startsWith(start))
        )
    )
    .map(taskFrom);
  const tasks = all.filter(({ weight }) => weight).sort(inOrder);
  const has: [LeftOut, boolean][] = [
    ['exams', all.some(({ kind }) => kind === 'exam')],
    ['tests', all.some(({ kind }) => kind === 'test')],
    ['hurdles', all.some(({ hurdle }) => hurdle)],
  ];
  const unseenHurdle = all.some(({ hurdle, weight }) => hurdle && !weight);
  return {
    unitCode: unit.unitCode,
    name: unit.name,
    level: String(unit.level),
    faculty: plainName(unit.school),
    subject: plainName(unit.academicOrg),
    open: unit.elective === 'open',
    notes: [
      ...unit.conditions,
      ...(unit.creditPoints > 6 ? ['Counts as 2 units'] : []),
      ...(unseenHurdle ? ['Hurdle without marks'] : []),
    ],
    tasks,
    has: has.filter(([, found]) => found).map(([kind]) => kind),
    reviewCount: unit.reviewCount,
    ratingCount: unit.ratingCount,
    rating: Number(unit.overallRating.toFixed(1)),
    score: unit.score,
  };
};

export const electivesAt = (
  units: IElective[],
  campus: string,
  when: Time
): Elective[] => {
  const periods = TIMES.find(({ value }) => value === when)?.periods ?? [];
  const offeredAs = periods.map((period) => `${period}, ${campus},`);
  return units
    .filter(({ offerings }) =>
      offerings.some(({ location, period }) =>
        offeredAs.includes(`${period}, ${location},`)
      )
    )
    .map((unit) => electiveFrom(unit, offeredAs));
};

type Limits = Pick<Choices, 'without' | 'level' | 'faculty'>;

const within = (picked: string[], value: string) =>
  !picked.length || picked.includes(value);

export const thatFit = (electives: Elective[], limits: Limits) =>
  electives.filter(
    ({ has, level, faculty }) =>
      !limits.without.some((kind) => has.includes(kind)) &&
      within(limits.level, level) &&
      within(limits.faculty, faculty)
  );

export const countOpen = (electives: Elective[]) =>
  electives.filter(({ open }) => open).length;

export const waysBack = (electives: Elective[], limits: Limits): WayBack[] => {
  const oneStep = [
    ...limits.without.map((kind) => ({
      label: `Allow ${kind}`,
      change: { without: limits.without.filter((other) => other !== kind) },
    })),
    { label: 'Any level', change: { level: [] } },
    { label: 'Any faculty', change: { faculty: [] } },
  ];
  const startAgain = {
    label: 'Start again',
    change: { without: [], level: [], faculty: [] },
  };
  const thatHelp = (ways: Omit<WayBack, 'count'>[]) =>
    ways
      .map((way) => ({
        ...way,
        count: countOpen(thatFit(electives, { ...limits, ...way.change })),
      }))
      .filter(({ count }) => count);
  const helpful = thatHelp(oneStep);
  return helpful.length ? helpful : thatHelp([startAgain]);
};

const bySubject = (a: Elective, b: Elective) =>
  a.subject.localeCompare(b.subject) || a.unitCode.localeCompare(b.unitCode);

const byRating = (a: Elective, b: Elective) =>
  b.score - a.score || bySubject(a, b);

const biggestTask = ({ tasks }: Elective) =>
  tasks.length ? Math.max(...tasks.map(({ weight }) => weight)) : 101;

const byBiggestTask = (a: Elective, b: Elective) =>
  biggestTask(a) - biggestTask(b) || byRating(a, b);

const ORDER = {
  rating: byRating,
  subject: bySubject,
  'smallest-tasks': byBiggestTask,
};

const openParts = (electives: Elective[], sort: Sort): Part[] => {
  switch (sort) {
    case 'rating': {
      const unrated = electives.filter(({ ratingCount }) => !ratingCount);
      return [
        {
          long: true,
          electives: electives.filter(({ ratingCount }) => ratingCount),
        },
        {
          title: `${unrated.length} without a rating yet`,
          note: 'Done one? Be the first to rate it.',
          electives: unrated,
        },
      ];
    }
    case 'subject':
      return [...new Set(electives.map(({ subject }) => subject))].map(
        (title) => ({
          title,
          electives: electives.filter(({ subject }) => subject === title),
        })
      );
    case 'smallest-tasks':
      return [{ electives }];
  }
};

export const partsOf = (electives: Elective[], sort: Sort): Part[] => {
  const sorted = [...electives].sort(ORDER[sort]);
  const ask = sorted.filter(({ open }) => !open);
  return [
    ...openParts(
      sorted.filter(({ open }) => open),
      sort
    ),
    {
      title: `${ask.length} more to ask about first`,
      note: "The handbook shows nothing against these, but they aren't on Monash's list. Ask the faculty before you count on one.",
      electives: ask,
    },
  ].filter((part) => part.electives.length);
};
