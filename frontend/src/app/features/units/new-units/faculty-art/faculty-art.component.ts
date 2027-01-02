import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-faculty-art',
  standalone: true,
  templateUrl: './faculty-art.component.html',
  styleUrl: './faculty-art.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
})
export class FacultyArtComponent {
  readonly code = input.required<string>();
}
