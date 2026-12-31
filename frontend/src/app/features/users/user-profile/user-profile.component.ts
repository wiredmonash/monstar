import { AsyncPipe } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { GradesSummaryComponent } from '@features/grades/grades-summary/grades-summary.component';
import { GRADES } from '@features/grades/grades-save.helper';
import { ReviewCardComponent } from '@features/reviews/review-card/review-card.component';
import { ReviewService } from '@features/reviews/review.service';
import { AutoSaveService } from '@features/auto-save/auto-save.service';
import { UserService } from '../user.service';
import { DEFAULT_PROFILE_IMG } from '@shared/constants';
import { IUpdateReview } from '@features/reviews/review.schema';
import { MessageService } from 'primeng/api';
import { SkeletonModule } from 'primeng/skeleton';
import { ToastModule } from 'primeng/toast';
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  distinctUntilChanged,
  first,
  forkJoin,
  map,
  Observable,
  of,
  shareReplay,
  switchMap,
  tap,
  timeout,
} from 'rxjs';
import { FinishedUnitsComponent } from './finished-units/finished-units.component';
import { ProfilePanelComponent } from './profile-panel/profile-panel.component';
import { State } from './user-profile.state';

const MARKS_WAIT = 3000;

@Component({
  selector: 'app-user-profile',
  standalone: true,
  imports: [
    AsyncPipe,
    FinishedUnitsComponent,
    GradesSummaryComponent,
    ProfilePanelComponent,
    ReviewCardComponent,
    SkeletonModule,
    ToastModule,
  ],
  providers: [MessageService],
  templateUrl: './user-profile.component.html',
  styleUrl: './user-profile.component.scss',
})
export class UserProfileComponent {
  private contributions = viewChild<ElementRef<HTMLElement>>('contributions');

  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  private injector = inject(Injector);

  private userService = inject(UserService);
  private reviewService = inject(ReviewService);
  private messageService = inject(MessageService);
  private saves = inject(AutoSaveService);
  private losesUnsaved = false;
  protected readonly logoutStep = signal<string | null>(null);

  private refreshReviews$ = new BehaviorSubject<void>(undefined);

  state$: Observable<State> = combineLatest([
    this.route.paramMap,
    this.userService.currentUser$.pipe(
      // A like changes the user too, but nothing this page loads
      distinctUntilChanged(
        (a, b) => a?._id === b?._id && a?.username === b?.username
      )
    ),
    this.refreshReviews$,
    this.userService.sessionAnswered$.pipe(
      first((answered) => answered !== undefined)
    ),
  ]).pipe(
    map(([params, currUser, _]) => [params, currUser] as const),
    switchMap(([params, currUser]) => {
      const username = params.get('username');
      if (!username) {
        return of({ user: null, currUser, reviews: [] });
      }

      const isSameUser = currUser && currUser.username === username;

      const userSource$ = isSameUser
        ? of(currUser)
        : this.userService
            .getByUsername(username)
            .pipe(catchError(() => of(null)));

      return userSource$.pipe(
        switchMap((user) => {
          if (!user) return of({ user: null, currUser, reviews: [] });

          return forkJoin([
            this.reviewService.getReviewsByUser(user._id),
            isSameUser ? this.marksInTime() : of(false),
          ]).pipe(
            map(([reviews, showFinishedUnits]) => ({
              user,
              currUser,
              // Map user as author to make it a IReviewAuthorPopulated type
              reviews: reviews.map((r) => ({ ...r, author: user })),
              showFinishedUnits,
            })),
            catchError(() => of({ user, currUser, reviews: [] }))
          );
        })
      );
    }),
    map(({ user, currUser, reviews, ...rest }) => ({
      ...rest,
      username: user?.username ?? null,
      authcate: user?.email?.slice(0, 8) ?? null,
      user: user ?? null,
      profileImg: user?.profileImg ?? DEFAULT_PROFILE_IMG,
      isCurrentUser:
        !!user && !!currUser && user.username === currUser.username,
      reviews: reviews.sort((a, b) => {
        // Sorting reviews by their unitcode digit
        const levelA = parseInt(a.unit.unitCode[3]);
        const levelB = parseInt(b.unit.unitCode[3]);
        return (
          levelA - levelB || a.unit.unitCode.localeCompare(b.unit.unitCode)
        );
      }),
    })),
    shareReplay(1)
  );

  private marksInTime() {
    const { status } = this.saves.open(GRADES);
    return toObservable(status, { injector: this.injector }).pipe(
      first((now) => now !== 'checking'),
      map((now) => now !== 'unreached'),
      timeout({ first: MARKS_WAIT, with: () => of(false) })
    );
  }

  onEditReview(review: IUpdateReview) {
    this.reviewService
      .editReview(review)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        tap(() => {
          this.messageService.add({
            severity: 'success',
            summary: 'Review updated!',
            detail: 'Your changes have been saved',
          });
          this.refreshReviews$.next();
        })
      )
      .subscribe({
        error: () =>
          this.messageService.add({
            severity: 'error',
            summary: 'Review not saved',
            detail: 'Something went wrong. Please try again',
          }),
      });
  }

  onDeleteReview(reviewId: string) {
    this.reviewService
      .deleteById(reviewId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        tap(() => {
          this.messageService.add({
            severity: 'success',
            summary: 'Deleted',
            detail: 'Review removed successfully',
          });
          this.contributions()?.nativeElement.focus({ preventScroll: true });
          this.userService.removeReview(reviewId);
          this.refreshReviews$.next();
        })
      )
      .subscribe({
        error: () =>
          this.messageService.add({
            severity: 'error',
            summary: 'Review not deleted',
            detail: 'Something went wrong. Please try again',
          }),
      });
  }

  onUsernameSaved(newUsername: string) {
    this.messageService.add({
      severity: 'success',
      summary: 'Username updated!',
      detail: `You are now known as ${newUsername}`,
    });
    this.router.navigate(['/user', newUsername]);
  }

  async logout(everywhere = false) {
    if (this.logoutStep()) return;
    this.logoutStep.set('Saving your marks…');
    const userId = this.userService.getId();
    const saved = await this.saves.flush();
    if (this.userService.getId() !== userId) {
      if (userId && this.losesUnsaved) await this.saves.forget(userId);
      await this.router.navigate(['/']);
      return;
    }
    if (!saved && !this.losesUnsaved) {
      this.losesUnsaved = true;
      this.messageService.add({
        severity: 'warn',
        summary: 'Not logged out',
        detail:
          'Your last changes to your marks are not saved. Log out again to lose them.',
        sticky: true,
      });
      setTimeout(() => this.logoutStep.set(null), 1000);
      return;
    }
    this.logoutStep.set('Logging out…');
    const forget = async () => {
      if (userId) await this.saves.forget(userId);
      await this.router.navigate(['/']);
    };
    this.userService.logout(everywhere).subscribe({
      next: forget,
      error: () => {
        if (!this.userService.currentUserValue) {
          void forget();
          return;
        }
        this.logoutStep.set(null);
        this.messageService.add({
          severity: 'error',
          summary: 'Not logged out',
          detail: 'Something went wrong. Please try again',
        });
      },
    });
  }

  deleteAccount(userId = this.userService.getId()) {
    if (!userId) return;

    this.userService.deleteAccount(userId).subscribe({
      next: async () => {
        await this.saves.forget(userId);
        await this.router.navigate(['/']);
      },
      error: () => {
        this.messageService.add({
          severity: 'error',
          summary: 'Account not deleted',
          detail: 'Something went wrong. Please try again',
        });
      },
    });
  }
}
