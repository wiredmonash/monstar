import { Fix } from './engine/auto-plan.types';
import { Item } from './engine/edit.types';
import { Slot } from './engine/periods.types';
import { Level } from './engine/rules.types';
import { SavedPlan } from './engine/share.types';
import { Card } from './planned-unit/planned-unit.types';

export interface SavedEntry {
  id: string;
  name: string;
  text: string;
}

export interface SavedPlans {
  active: string | null;
  plans: SavedEntry[];
}

export interface NamedPlan {
  id: string;
  name: string;
  plan: SavedPlan;
}

export type Suits = 'ok' | Level | undefined;

export type AutoState =
  | { status: 'idle' | 'working' | 'timeout' }
  | { status: 'found'; units: number; electives: number; proven: boolean }
  | { status: 'impossible'; conflict: string[]; fixes?: Fix[] };

export interface Semester {
  slot: Slot;
  cards: Card[];
  gaps: number[];
  load?: { credits: number; level?: Level };
  closable: boolean;
}

export interface Spot {
  slot: Slot;
  gap: number;
  instead?: Item;
}

export type Shelf = 'done' | 'waiting';
