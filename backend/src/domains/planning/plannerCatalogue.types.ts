import type { InferSchemaType } from 'mongoose';

import type { Unit } from '@domains/academics/units';

interface RequisiteGroup {
  need: number;
  units: string[];
  loosened?: true;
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
  written?: true;
  discontinued?: true;
  rating?: number;
  reviews?: number;
}

export interface PlannerCatalogue {
  year?: number;
  units: PlannerUnit[];
}

export type PlannerFields = Pick<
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
