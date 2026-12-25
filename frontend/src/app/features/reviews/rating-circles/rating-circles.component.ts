import { ChangeDetectionStrategy, Component, input } from '@angular/core';

// A rating out of five, drawn as a row of circles.
@Component({
  selector: 'app-rating-circles',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'img', '[attr.aria-label]': "rating() + ' out of 5'" },
  templateUrl: './rating-circles.component.html',
  styleUrl: './rating-circles.component.scss',
})
export class RatingCirclesComponent {
  rating = input.required<number>();
}
