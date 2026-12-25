import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { StudentSave } from '@features/saves/student-save';
import { MOST_PLANS, SavedPlans } from '../planner.save';

/** What went wrong with saving, or needs an answer. Nothing when all is well. */
@Component({
  selector: 'app-save-status',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './save-status.component.html',
  styleUrl: './save-status.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SaveStatusComponent {
  save = input.required<StudentSave<SavedPlans>>();
  /** A notice went away with the button that was pressed */
  answered = output<void>();

  readonly MOST_PLANS = MOST_PLANS;
  /** Two devices can have too many together */
  count = computed(() => this.save().data()?.plans.length ?? 0);
}
