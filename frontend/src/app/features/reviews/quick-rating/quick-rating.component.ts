import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  computed,
  inject,
  input,
  OnInit,
  viewChild,
} from '@angular/core';
import {
  outputFromObservable,
  takeUntilDestroyed,
  toSignal,
} from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { UserService } from '@features/users/user.service';
import { MessageService } from 'primeng/api';
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  concatMap,
  EMPTY,
  filter,
  Subject,
  tap,
} from 'rxjs';
import { RatingComponent } from '../rating/rating.component';
import { ReviewService } from '../review.service';
import { QuickRating } from './quick-rating.types';

@Component({
  selector: 'app-quick-rating',
  standalone: true,
  imports: [RatingComponent, RouterLink],
  templateUrl: './quick-rating.component.html',
  styleUrl: './quick-rating.component.scss',
  host: { '[class.in-list]': 'name() !== undefined' },
})
export class QuickRatingComponent implements OnInit {
  readonly unitCode = input.required<string>();
  readonly name = input<string>();

  private readonly location = inject(Location);
  private readonly messageService = inject(MessageService);
  private readonly reviewService = inject(ReviewService);
  private readonly userService = inject(UserService);

  private readonly rating = viewChild.required(RatingComponent);
  private readonly saved$ = new Subject<number[]>();
  readonly rated = outputFromObservable(this.saved$);

  private readonly unsaved$ = new BehaviorSubject<QuickRating | undefined>(
    undefined
  );
  private readonly unsaved = toSignal(this.unsaved$);
  private readonly user = toSignal(this.userService.currentUser$);
  private readonly answered = toSignal(this.userService.sessionAnswered$);

  protected readonly signedOut = computed(
    () => this.answered() !== undefined && !this.user()
  );
  protected readonly stars = computed(() => {
    const unsaved = this.unsaved();
    return unsaved?.unitCode === this.unitCode()
      ? unsaved.stars
      : (this.user()?.quickRatings?.[this.unitCode()] ?? 0);
  });

  constructor() {
    combineLatest([this.unsaved$, this.userService.confirmedAccount$])
      .pipe(
        takeUntilDestroyed(),
        concatMap(([rating, account]) =>
          rating && account ? this.save(rating) : EMPTY
        )
      )
      .subscribe(this.saved$);
  }

  ngOnInit() {
    const { stars, ...state } = this.navigationState;
    if (typeof stars !== 'number') return;
    this.location.replaceState(this.location.path(true), '', state);
    this.rate(stars);
  }

  private get navigationState(): { stars?: unknown } {
    return this.location.getState() ?? {};
  }

  focus() {
    this.rating().focus();
  }

  protected rate(stars: number) {
    this.unsaved$.next({ unitCode: this.unitCode(), stars });
  }

  private save(rating: QuickRating) {
    const { unitCode, stars } = rating;
    return this.reviewService.saveQuickRating(unitCode, stars).pipe(
      tap(() => {
        this.userService.setQuickRating(unitCode, stars);
        if (this.unsaved$.value === rating) this.unsaved$.next(undefined);
      }),
      filter(() => unitCode === this.unitCode()),
      catchError(({ status }: HttpErrorResponse) => {
        this.unsaved$.next(undefined);
        this.messageService.add({
          severity: 'error',
          summary: 'Rating not saved',
          detail:
            status === 409
              ? 'You have already reviewed this unit'
              : 'Something went wrong. Please try again',
        });
        return EMPTY;
      })
    );
  }
}
