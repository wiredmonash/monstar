import { Component, computed, input } from '@angular/core';
import { Grade } from '@features/units/enums';
import { IUnitDeeplyPopulated } from '@features/units/unit.schema';

const GRADES: Grade[] = ['HD', 'D', 'C', 'P', 'N'];

@Component({
  selector: 'app-grade-bars',
  standalone: true,
  templateUrl: './grade-bars.component.html',
  styleUrl: './grade-bars.component.scss',
})
export class GradeBarsComponent {
  counts = input<IUnitDeeplyPopulated['gradeCounts']>();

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
