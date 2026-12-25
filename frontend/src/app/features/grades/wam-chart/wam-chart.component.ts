import { Component, input, output } from '@angular/core';

export interface ChartUnit {
  id: number;
  code: string;
  mark: number;
  grade: string;
  /** What the unit counts for, relative to the others. */
  weight: number;
  whatIf: boolean;
}

/**
 * One column per unit: as wide as the unit counts, as tall as its mark. The
 * WAM is the level all that area would settle at.
 */
@Component({
  selector: 'app-wam-chart',
  standalone: true,
  templateUrl: './wam-chart.component.html',
  styleUrl: './wam-chart.component.scss',
})
export class WamChartComponent {
  readonly units = input.required<ChartUnit[]>();
  readonly wam = input<number | null>(null);
  readonly target = input.required<number>();
  readonly picked = output<number>();

  protected readonly bands = [
    { grade: 'HD', from: 80 },
    { grade: 'D', from: 70 },
    { grade: 'C', from: 60 },
    { grade: 'P', from: 50 },
  ];
}
