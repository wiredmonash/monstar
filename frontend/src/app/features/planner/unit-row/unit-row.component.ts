import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { Unit } from '../engine/catalogue.types';
import { plural } from '../planner-text.helper';

@Component({
  selector: 'app-unit-row',
  standalone: true,
  templateUrl: './unit-row.component.html',
  styleUrl: './unit-row.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnitRowComponent {
  unit = input.required<Unit>();
  note = input<string>();
  warn = input(false);
  action = input('Add');
  quiet = input(false);
  pick = output<string>();
  show = output<string>();

  plural = plural;
}
