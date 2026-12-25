import { Component, computed, input } from '@angular/core';
import { Grade, GradeCounts } from '@features/units/enums';

const GRADES: Grade[] = ['HD', 'D', 'C', 'P', 'N'];

/** How many reviews of a unit have each grade. */
@Component({
  selector: 'app-grade-bars',
  standalone: true,
  templateUrl: './grade-bars.component.html',
  styleUrl: './grade-bars.component.scss',
})
export class GradeBarsComponent {
  counts = input<GradeCounts>();

  bars = computed(() => {
    const counts = this.counts();
    if (!counts) return [];
    const most = Math.max(...GRADES.map((grade) => counts[grade]));
    return GRADES.map((grade) => ({
      grade,
      count: counts[grade],
      height: counts[grade] / most,
    }));
  });
  total = computed(() =>
    this.bars().reduce((total, { count }) => total + count, 0)
  );
}
