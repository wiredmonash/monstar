import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { finalResult } from '@features/grades/engine/grade-record';
import { RecordUnit } from '@features/grades/engine/grade-record.types';
import { GradesService } from '@features/grades/grades.service';
import { IReviewFullyPopulated } from '@features/reviews/review.schema';

const NOT_FINISHED: RecordUnit['outcome'][] = ['CREDIT', 'WDN', 'WN'];

@Component({
  selector: 'app-finished-units',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './finished-units.component.html',
  styleUrl: './finished-units.component.scss',
})
export class FinishedUnitsComponent {
  readonly reviews = input.required<IReviewFullyPopulated[]>();

  private readonly record = inject(GradesService).record;

  protected readonly units = computed(() => {
    const ratings = new Map(
      this.reviews().map(({ unit, overallRating }) => [
        unit.unitCode.toUpperCase(),
        overallRating,
      ])
    );
    const finished = this.record().units.filter(
      (unit) =>
        unit.name && finalResult(unit) && !NOT_FINISHED.includes(unit.outcome)
    );
    return [...new Map(finished.map(({ code, name }) => [code, name]))]
      .map(([code, name]) => ({ code, name, rating: ratings.get(code) }))
      .sort((a, b) => (a.code[3] + a.code).localeCompare(b.code[3] + b.code));
  });
  protected readonly reviewed = computed(
    () => this.units().filter(({ rating }) => rating !== undefined).length
  );
}
