import { Item } from '../engine/edit.types';
import { Level } from '../engine/rules.types';

export interface Card {
  item: Item;
  title: string;
  width: number;
  level?: Level;
  text?: string;
  more: number;
  reason?: string;
  locked: boolean;
  mark?: 'selected' | 'before' | 'after';
  carried: boolean;
}
