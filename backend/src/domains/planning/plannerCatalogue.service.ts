import { Unit } from '@domains/academics/units';

import type { PlannerCatalogue, PlannerFields } from './plannerCatalogue.types';

const FIELDS = {
  unitCode: 1,
  name: 1,
  creditPoints: 1,
  handbookYear: 1,
  discontinued: 1,
  requisites: 1,
  'offerings.period': 1,
  'offerings.location': 1,
  avgOverallRating: 1,
  reviewCount: { $size: { $ifNull: ['$reviews', []] } },
} as const;

const toGroups = (
  groups?:
    | {
        NumReq?: number | null;
        units?: string[] | null;
        loosened?: boolean | null;
      }[]
    | null
) =>
  groups?.length
    ? groups.map(({ NumReq, units, loosened }) => ({
        need: NumReq ?? 1,
        units: units ?? [],
        loosened: loosened || undefined,
      }))
    : undefined;

const toCampusesByPeriod = (
  offerings?: { period: string; location: string }[] | null
) => {
  if (!offerings?.length) return undefined;
  const campuses: Record<string, string[]> = {};
  for (const { period, location } of offerings) {
    campuses[period] ??= [];
    if (!campuses[period].includes(location)) campuses[period].push(location);
  }
  return campuses;
};

export const fetchPlannerCatalogue = async (): Promise<PlannerCatalogue> => {
  const units = await Unit.aggregate<PlannerFields>([
    { $sort: { unitCode: 1 } },
    { $project: FIELDS },
  ]);

  return {
    year: units.reduce<number | undefined>(
      (latest, { handbookYear }) =>
        Math.max(latest ?? 0, handbookYear ?? 0) || undefined,
      undefined
    ),
    units: units.map((unit) => ({
      code: unit.unitCode.toUpperCase(),
      name: unit.name,
      creditPoints: unit.creditPoints,
      offerings: toCampusesByPeriod(unit.offerings),
      prerequisites: toGroups(unit.requisites?.prerequisites),
      corequisites: toGroups(unit.requisites?.corequisites),
      prohibitions: unit.requisites?.prohibitions?.length
        ? unit.requisites.prohibitions
        : undefined,
      cpRequired: unit.requisites?.cpRequired || undefined,
      permission: unit.requisites?.permission || undefined,
      written: unit.requisites?.written?.length ? true : undefined,
      discontinued: unit.discontinued || undefined,
      ...(unit.reviewCount &&
        unit.avgOverallRating && {
          rating: Math.round(unit.avgOverallRating * 10) / 10,
          reviews: unit.reviewCount,
        }),
    })),
  };
};

export const fetchWrittenRules = async (
  unitCode: string
): Promise<string[] | undefined> => {
  const unit = await Unit.findOne(
    { unitCode: unitCode.toLowerCase() },
    'requisites.written'
  )
    .lean()
    .exec();
  return unit ? (unit.requisites?.written ?? []) : undefined;
};
