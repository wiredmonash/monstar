import Unit from './unit.model';

interface RequisiteGroup {
  need: number;
  units: string[];
}

export interface PlannerUnit {
  code: string;
  name: string;
  creditPoints: number;
  offerings?: Record<string, string[]>;
  prerequisites?: RequisiteGroup[];
  corequisites?: RequisiteGroup[];
  prohibitions?: string[];
  cpRequired?: number;
  permission?: true;
  discontinued?: true;
}

export interface PlannerCatalogue {
  year?: number;
  units: PlannerUnit[];
}

const FIELDS =
  'unitCode name creditPoints handbookYear discontinued requisites ' +
  'offerings.period offerings.location';

const toGroups = (
  groups?: { NumReq?: number | null; units?: string[] | null }[] | null
) =>
  groups?.length
    ? groups.map(({ NumReq, units }) => ({
        need: NumReq ?? 1,
        units: units ?? [],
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
  const units = await Unit.find({}, FIELDS).sort({ unitCode: 1 }).lean().exec();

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
      discontinued: unit.discontinued || undefined,
    })),
  };
};
