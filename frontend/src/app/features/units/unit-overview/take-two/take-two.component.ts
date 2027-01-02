import { DecimalPipe, UpperCasePipe } from '@angular/common';
import { Component, computed, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, of, startWith, switchMap } from 'rxjs';
import { GetUnitService } from '../../get-unit.service';
import {
  countText,
  overallRatingOf,
  starsOf,
} from '../../overall-rating.helper';
import { IUnitDeeplyPopulated } from '../../unit.schema';

const list = new Intl.ListFormat('en-AU');

@Component({
  selector: 'app-take-two',
  standalone: true,
  imports: [DecimalPipe, RouterLink, UpperCasePipe],
  templateUrl: './take-two.component.html',
  styleUrl: './take-two.component.scss',
})
export class TakeTwoComponent {
  private readonly getUnitService = inject(GetUnitService);

  readonly unit = input.required<IUnitDeeplyPopulated>();
  readonly older = input.required<string[]>();

  protected readonly olderUnits = toSignal(
    toObservable(this.older).pipe(
      switchMap((codes) =>
        forkJoin(
          codes.map((code) =>
            this.getUnitService.getByUnitcode(code, false, false)
          )
        ).pipe(
          catchError(() => of([])),
          startWith([])
        )
      )
    ),
    { initialValue: [] }
  );
  protected readonly takes = computed(() =>
    this.older().map((code) => {
      const unit = this.olderUnits().find(({ unitCode }) => unitCode === code);
      return { code, name: unit?.name, overall: unit && overallRatingOf(unit) };
    })
  );
  protected readonly reviewCount = computed(() =>
    this.takes().reduce(
      (sum, { overall }) => sum + (overall?.reviewCount ?? 0),
      0
    )
  );

  protected readonly title = computed(() => {
    const [code, ...older] = [this.unit().unitCode, ...this.older()].map(
      (unitCode) => unitCode.toUpperCase()
    );
    return `${code} took over from ${list.format(older)}`;
  });

  protected readonly countText = countText;
  protected readonly starsOf = starsOf;
}
