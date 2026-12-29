import { Slot } from './periods.types';
import { SavedPlan } from './share.types';

export type Place = 'done' | 'waiting' | Slot['key'];

export interface Item {
  code: string;
  place: Place;
  index: number;
}

export type Span = Pick<SavedPlan, 'startYear' | 'years' | 'midYear'>;
