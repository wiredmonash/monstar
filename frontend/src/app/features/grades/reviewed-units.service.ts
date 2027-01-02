import { inject, Injectable } from '@angular/core';
import { same } from '@features/auto-save/merge.helper';
import { IReviewFullyPopulated } from '@features/reviews/review.schema';
import { ReviewService } from '@features/reviews/review.service';
import { UserService } from '@features/users/user.service';
import {
  distinctUntilChanged,
  map,
  of,
  shareReplay,
  startWith,
  switchMap,
} from 'rxjs';
import { BLANK } from './engine/grade-record';
import { RecordUnit } from './engine/grade-record.types';
import { foundUnit } from './found-unit.helper';

function fromReviews(reviews: IReviewFullyPopulated[]): RecordUnit[] {
  const units = reviews.map(({ unit }) => foundUnit(unit));
  const once = new Map(units.map((unit) => [unit.code, unit]));
  return [...once].map(([id, unit]) => ({ ...unit, ...BLANK, id }));
}

@Injectable({ providedIn: 'root' })
export class ReviewedUnitsService {
  private readonly reviews = inject(ReviewService);

  readonly units$ = inject(UserService).currentUser$.pipe(
    map((user) => user && { id: user._id, reviews: user.reviews }),
    distinctUntilChanged((a, b) => same(a, b)),
    switchMap((user) =>
      user
        ? this.reviews
            .getReviewsByUser(user.id)
            .pipe(map(fromReviews), startWith(undefined))
        : of<RecordUnit[]>([])
    ),
    shareReplay(1)
  );
}
