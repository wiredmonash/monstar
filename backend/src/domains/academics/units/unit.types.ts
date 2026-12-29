import type { DocOf, PlainOf } from '@shared/types';

import UnitModel from './unit.model';

export type IUnit = DocOf<typeof UnitModel>;
export type IUnitLean = PlainOf<typeof UnitModel>;

type OneOrMore = string | string[];

export interface UnitFilters {
  search?: OneOrMore;
  faculty?: OneOrMore;
  semesters?: OneOrMore;
  campuses?: OneOrMore;
  level?: OneOrMore;
  showReviewed?: OneOrMore;
  showUnreviewed?: OneOrMore;
  hideNoOfferings?: OneOrMore;
}
