import { Group, Unit } from './catalogue.types';
import { Slot } from './periods.types';
import { Issue } from './rules.types';

export type Reason =
  | { code: string; group: Group }
  | { code: string; credit: number };

export interface Fit {
  unit: Unit;
  issues: Issue[];
  heavy: boolean;
}

export interface Swap extends Fit {
  slot?: Slot;
}
