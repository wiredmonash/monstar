import { Placement } from './rules.types';

export interface PlanPlacement extends Placement {
  locked?: boolean;
  added?: boolean;
}

export interface SavedPlan {
  startYear: number;
  years: number;
  midYear: boolean;
  campuses: string[];
  limit: number;
  total: number;
  done: string[];
  waiting: string[];
  placements: PlanPlacement[];
  extraSlots: string[];
}
