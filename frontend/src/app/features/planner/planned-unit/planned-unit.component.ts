import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { ELECTIVE } from '../engine/catalogue';
import { Item } from '../engine/edit';
import { Level } from '../engine/rules';
import { nameOf } from '../planner-text';

/** A unit as the board shows it */
export interface Card {
  item: Item;
  title: string;
  level?: Level;
  text?: string;
  /** Issues besides the one in `text` */
  more: number;
  locked: boolean;
  /** Selected, or how it relates to the unit that is */
  mark?: 'selected' | 'before' | 'after';
  /** On the move with the keyboard */
  carried: boolean;
}

/**
 * Its own component, so that the drag directive next to it finds the drop list
 * it is used in. In a shared ng-template it would look where that is declared.
 */
@Component({
  selector: 'button[app-planned-unit]',
  standalone: true,
  templateUrl: './planned-unit.component.html',
  styleUrl: './planned-unit.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    type: 'button',
    'aria-keyshortcuts': 'Space Delete',
    '[attr.data-code]': 'card().item.code',
    '[class.error]': "card().level === 'error'",
    '[class.check]': "card().level === 'check'",
    '[class.elective]': 'elective()',
    '[class.selected]': "card().mark === 'selected'",
    '[class.before]': "card().mark === 'before'",
    '[class.after]': "card().mark === 'after'",
    '[class.carried]': 'card().carried',
    // Space picks the card up, so it must not click it as well
    '(keyup.space)': '$event.preventDefault()',
  },
})
export class PlannedUnitComponent {
  card = input.required<Card>();
  name = computed(() => nameOf(this.card().item.code));
  elective = computed(() => this.card().item.code === ELECTIVE);
}
