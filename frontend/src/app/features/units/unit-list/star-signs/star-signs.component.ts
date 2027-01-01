import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { STAR_SIGNS } from './star-signs';
import type { Faculty } from './star-signs.types';

@Component({
  selector: 'app-star-signs',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  templateUrl: './star-signs.component.html',
  styleUrl: './star-signs.component.scss',
})
export class StarSignsComponent {
  readonly faculties = input.required<Faculty[]>();
  readonly picked = input.required<string[]>();

  protected readonly strokes = STAR_SIGNS;
  protected readonly signs = computed(() => {
    const signs = Object.keys(STAR_SIGNS).flatMap((code) =>
      this.faculties().filter((faculty) => faculty.code === code)
    );
    let front = 0;
    for (const faculty of this.picked()) {
      const at = signs.findIndex((sign) => sign.value === faculty);
      if (at < front) continue;
      [signs[front], signs[at]] = [signs[at], signs[front]];
      front++;
    }
    return signs;
  });
}
