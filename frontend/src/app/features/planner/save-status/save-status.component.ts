import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StudentSave } from '@features/saves/student-save';
import { SavedPlans } from '../planner.save';

/** Where the plans are saved, and what the student can do if they are not */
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
  /** Nothing to save yet, so only trouble is worth a line */
  quiet = input(false);
}
