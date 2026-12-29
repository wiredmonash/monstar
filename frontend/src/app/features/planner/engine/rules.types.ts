import { Group } from './catalogue.types';
import { LoadTerm, Slot } from './periods.types';

export interface Placement {
  code: string;
  slot: Slot;
}

export interface Settings {
  campuses: readonly string[];
  limit: number;
}

export interface Plan extends Settings {
  done: readonly string[];
  placements: readonly Placement[];
}

export type Level = 'error' | 'check';

export type Issue = { code: string; rule: string; level: Level } & (
  | { kind: 'gone' }
  | { kind: 'unknown' }
  | { kind: 'permission' }
  | { kind: 'written' }
  | { kind: 'unoffered' }
  | { kind: 'period'; periods: string[] }
  | { kind: 'campus'; campuses: string[] }
  | {
      kind: 'prerequisite' | 'corequisite';
      group: Group;
      short: number;
      late: string[];
      why?: 'overlap' | 'unclear' | 'gone' | 'loosened';
    }
  | { kind: 'prohibition'; other: string }
  | { kind: 'credit'; need: number; have: number }
);

export interface Load {
  year: number;
  term: LoadTerm;
  credits: number;
  level?: Level;
}

export interface Report {
  issues: Issue[][];
  loads: Load[];
  errors: number;
  checks: number;
}

export type Relation = 'before' | 'nearly' | 'with' | 'during' | 'after';
