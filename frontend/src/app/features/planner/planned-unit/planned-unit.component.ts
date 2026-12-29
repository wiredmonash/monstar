import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { ELECTIVE } from '../engine/catalogue';
import { Item } from '../engine/edit';
import { Level } from '../engine/rules.types';
import { nameOf } from '../planner-text.helper';

/** A unit as the board shows it */
export interface Card {
  item: Item;
  title: string;
  /** Places of 6 credit points it takes up */
  width: number;
  level?: Level;
  text?: string;
  /** Issues besides the one in `text` */
  more: number;
  /** What the auto-planner added it for */
  reason?: string;
  locked: boolean;
  /** Selected, or how it relates to the unit that is */
  mark?: 'selected' | 'before' | 'after';
  /** On the move with the keyboard */
  carried: boolean;
}

/** The inside of a card, coloured by the level of the unit */
@Component({
  selector: 'app-planned-unit',
  standalone: true,
  templateUrl: './planned-unit.component.html',
  styleUrl: './planned-unit.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': 'tone()' },
})
export class PlannedUnitComponent {
  card = input.required<Card>();
  name = computed(() => nameOf(this.card().item.code));
  tone = computed(() => toneOf(this.card().item.code));
}

/** Levels above 4 are postgraduate, and share a colour with 4 */
export const levelOf = (code: string) =>
  Math.min(4, Math.max(1, Number(code[3])));

export const toneOf = (code: string) =>
  code === ELECTIVE ? 'elective' : `level-${levelOf(code)}`;
