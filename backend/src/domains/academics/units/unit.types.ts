import type { QuerySelector } from 'mongoose';

import type { DocOf, PlainOf } from '@shared/types';

import UnitModel from './unit.model';

export type IUnit = DocOf<typeof UnitModel>;
type IUnitLean = PlainOf<typeof UnitModel>;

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

type Conditions<T> = { [K in keyof T]?: T[K] | QuerySelector<T[K] | null> };

export type OfferingQuery = Conditions<IUnitLean['offerings'][number]>;
export type UnitQuery = Conditions<IUnitLean> & {
  $or?: Conditions<IUnitLean>[];
  $nor?: Conditions<IUnitLean>[];
};
