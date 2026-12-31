import { Placement } from './rules.types';

export interface SavedPlan {
  startYear: number;
  years: number;
  midYear: boolean;
  campuses: string[];
  limit: number;
  done: string[];
  waiting: string[];
  placements: (Placement & { locked?: boolean })[];
  extraSlots: string[];
}
