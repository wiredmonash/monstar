import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { ELECTIVE } from '../engine/catalogue';
import { nameOf } from '../planner-text.helper';
import { Card } from './planned-unit.types';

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

export const levelOf = (code: string) =>
  Math.min(4, Math.max(1, Number(code[3])));

export const toneOf = (code: string) =>
  code === ELECTIVE ? 'elective' : `level-${levelOf(code)}`;
