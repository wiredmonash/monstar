import { overallRatingOf } from './overall-rating.helper';
import { IOffering, IUnitDeeplyPopulated, UnitCardData } from './unit.schema';

export const isNewUnit = (unit: UnitCardData | IUnitDeeplyPopulated) =>
  (unit.newIn ?? 0) >= new Date().getFullYear() && !overallRatingOf(unit).count;

export const semesterOf = (period: string) => {
  if (period.includes('Northern')) return undefined;
  if (period.startsWith('First semester')) return 1;
  return period.startsWith('Second semester') ? 2 : undefined;
};

export const firstSemesterOf = (
  offerings: Pick<IOffering, 'period'>[] | null
) => {
  const semesters = (offerings ?? []).map(({ period }) => semesterOf(period));
  return semesters.includes(1) ? 1 : semesters.find(Boolean);
};
