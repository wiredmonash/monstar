import { booleanAttribute, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { countText } from '../../overall-rating.helper';
import { Elective } from '../electives.types';

const MARKS_PER_STUD = 5;

@Component({
  selector: 'app-elective-wall',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './elective-wall.component.html',
  styleUrl: './elective-wall.component.scss',
  host: { '[class.long]': 'long()' },
})
export class ElectiveWallComponent {
  readonly elective = input.required<Elective>();
  readonly long = input(false, { transform: booleanAttribute });

  protected readonly countText = countText;

  protected studs(weight: number): number {
    return Math.max(1, Math.round(weight / MARKS_PER_STUD));
  }
}
