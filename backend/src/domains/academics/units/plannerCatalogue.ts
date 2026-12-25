import { InferSchemaType } from 'mongoose';

import Unit from './unit.model';

interface RequisiteGroup {
  need: number;
  units: string[];
  /** The handbook asks for more than this */
  loosened?: true;
}

/** One unit as the course planner reads it. Empty fields are left out. */
export interface PlannerUnit {
  code: string;
  name: string;
  creditPoints: number;
  /** Campuses by teaching period */
  offerings?: Record<string, string[]>;
  prerequisites?: RequisiteGroup[];
  corequisites?: RequisiteGroup[];
  prohibitions?: string[];
  cpRequired?: number;
  permission?: true;
  /** Has rules that are only text, see `fetchWrittenRules` */
  written?: true;
  discontinued?: true;
  /** Average of the students' ratings. Left out when there are no reviews. */
  rating?: number;
  reviews?: number;
}

export interface PlannerCatalogue {
  /** The handbook year the units were read from */
  year?: number;
  units: PlannerUnit[];
}

// Only what the planner reads. The rest is most of a unit's size.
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

type PlannerFields = Pick<
  InferSchemaType<typeof Unit.schema>,
  | 'unitCode'
  | 'name'
  | 'creditPoints'
  | 'handbookYear'
  | 'discontinued'
  | 'requisites'
  | 'offerings'
  | 'avgOverallRating'
> & { reviewCount: number };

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

/**
 * Every unit with the rules the course planner checks, small enough to send
 * whole, so plans are checked in the browser. Only a signed-in student's own
 * saves send plans here.
 */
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

/**
 * The rules of a unit that are only text. `undefined` if there is no such unit.
 */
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
