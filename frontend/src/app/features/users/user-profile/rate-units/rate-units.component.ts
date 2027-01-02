import { Location } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  viewChildren,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { finalResult } from '@features/grades/engine/grade-record';
import { RecordUnit } from '@features/grades/engine/grade-record.types';
import { GradesService } from '@features/grades/grades.service';
import { UnitSearchComponent } from '@features/grades/unit-search/unit-search.component';
import { FoundUnit } from '@features/grades/unit-search/unit-search.types';
import { QuickRatingComponent } from '@features/reviews/quick-rating/quick-rating.component';
import { IReviewFullyPopulated } from '@features/reviews/review.schema';
import { UserService } from '../../user.service';

const NOT_FINISHED: RecordUnit['outcome'][] = ['CREDIT', 'WDN', 'WN'];

@Component({
  selector: 'app-rate-units',
  standalone: true,
  imports: [QuickRatingComponent, UnitSearchComponent],
  templateUrl: './rate-units.component.html',
  styleUrl: './rate-units.component.scss',
})
export class RateUnitsComponent {
  readonly reviews = input.required<IReviewFullyPopulated[]>();
  readonly showFinished = input(false);

  private readonly injector = inject(Injector);
  private readonly record = inject(GradesService).record;
  private readonly user = toSignal(inject(UserService).currentUser$);
  private readonly rows = viewChildren(QuickRatingComponent);
  private readonly picked = signal<FoundUnit[]>([]);

  protected readonly units = computed(() => {
    const reviews = new Map(
      this.reviews().map(({ unit, overallRating }) => [
        unit.unitCode.toUpperCase(),
        overallRating,
      ])
    );
    const rated = Object.keys(this.user()?.quickRatings ?? {}).map((code) => ({
      code: code.toUpperCase(),
      name: '',
    }));
    const finished = this.record().units.filter(
      (unit) =>
        this.showFinished() &&
        unit.name &&
        finalResult(unit) &&
        !NOT_FINISHED.includes(unit.outcome)
    );
    const names = [...rated, ...this.picked(), ...finished];
    const picks = this.picked().map(({ code }) => code);
    return [...new Map(names.map(({ code, name }) => [code, name]))]
      .map(([code, name]) => ({ code, name, review: reviews.get(code) }))
      .sort(
        (a, b) =>
          picks.lastIndexOf(b.code) - picks.lastIndexOf(a.code) ||
          (a.code[3] + a.code).localeCompare(b.code[3] + b.code)
      );
  });

  constructor() {
    const state: { rate?: unknown } = inject(Location).getState() ?? {};
    const host = inject<ElementRef<HTMLElement>>(ElementRef);
    if (state.rate) afterNextRender(() => host.nativeElement.scrollIntoView());
  }

  protected add(unit: FoundUnit) {
    this.picked.update((units) => [...units, unit]);
    afterNextRender(
      () =>
        this.rows()
          .find((row) => row.unitCode() === unit.code.toLowerCase())
          ?.focus(),
      { injector: this.injector }
    );
  }
}
