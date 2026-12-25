import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StudentSave } from '@features/saves/student-save';
import { SavedPlans } from '../planner.save';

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
}
