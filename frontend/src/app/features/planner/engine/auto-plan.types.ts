import { Unit } from './catalogue.types';
import { PbSolver } from './pb-solver';
import { Term } from './pb-solver.types';
import { Slot } from './periods.types';
import { Placement, Settings } from './rules.types';

export interface Goal extends Settings {
  wanted: readonly string[];
  done: readonly string[];
  locked: readonly Placement[];
  startYear: number;
  years: number;
  midYear: boolean;
  open: readonly string[];
}

export type AutoPlan =
  | {
      status: 'found';
      placements: Placement[];
      proven: boolean;
    }
  | {
      status: 'impossible';
      conflict: string[];
    }
  | { status: 'timeout' };

export interface Budget {
  search: number;
  patience: number;
  improve: number;
  explain: number;
}

export interface Choice {
  unit: Unit;
  slot: Slot;
  literal: number;
}

export type Scope = 'all' | 'distinct' | 'near';

export interface Model {
  solver: PbSolver;
  rules: Map<string, number>;
  checks: Term[];
  early: Term[];
  late: Set<number>;
  all: Choice[];
  electives: Map<Slot, number[]>;
  electiveLiterals: number[];
  loads: [index: number, terms: Term[]][];
  wanted: Set<string>;
  complete: boolean;
}

export type Fix =
  | { kind: 'limit'; limit: number }
  | { kind: 'years'; years: number }
  | { kind: 'open'; open: string[] }
  | { kind: 'campuses' }
  | { kind: 'unlock' }
  | { kind: 'drop'; code: string };

export interface PlacementMessage {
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
