import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { MOST_PLANS } from '../planner-save.helper';
import { PlannerService } from '../planner.service';

@Component({
  selector: 'app-save-status',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './save-status.component.html',
  styleUrl: './save-status.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SaveStatusComponent {
  save = input.required<PlannerService['save']>();

  readonly returnHere = { returnTo: '/planner' };
  readonly MOST_PLANS = MOST_PLANS;
  count = computed(() => this.save().data()?.plans.length ?? 0);
}
