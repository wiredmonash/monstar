import { AutoPlan, Fix, Goal } from './auto-plan.types';

/** Messages lose object identity, which slots rely on, so they carry keys */
interface PlacementMessage {
  code: string;
  slot: string;
}

export interface AutoPlanRequest {
  goal: Omit<Goal, 'locked'> & { locked: PlacementMessage[] };
}

export type AutoPlanReply =
  | Exclude<AutoPlan, { status: 'found' }>
  | { status: 'found'; proven: boolean; placements: PlacementMessage[] }
  | { status: 'fixes'; fixes: Fix[] };
