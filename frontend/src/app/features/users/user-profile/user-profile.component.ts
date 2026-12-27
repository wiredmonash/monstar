import { AsyncPipe } from '@angular/common';
import { Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { GradesSummaryComponent } from '@features/grades/grades-summary/grades-summary.component';
import { ReviewCardComponent } from '@features/reviews/review-card/review-card.component';
import { ReviewService } from '@features/reviews/review.service';
import { StudentSaves } from '@features/saves/student-saves.service';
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
  map,
  Observable,
  of,
  finalize,
  shareReplay,
  switchMap,
  tap,
} from 'rxjs';
import { ProfilePanelComponent } from './profile-panel/profile-panel.component';
import { State } from './user-profile.state';

@Component({
  selector: 'app-user-profile',
  standalone: true,
  imports: [
    AsyncPipe,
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
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  private userService = inject(UserService);
  private reviewService = inject(ReviewService);
  private messageService = inject(MessageService);
  private saves = inject(StudentSaves);
  /** The student knows that signing out loses what could not be saved. */
  private losesUnsaved = false;
  private leaving = false;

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

          return this.reviewService.getReviewsByUser(user._id).pipe(
            map((reviews) => ({
              user,
              currUser,
              // Map user as author to make it a IReviewAuthorPopulated type
              reviews: reviews.map((r) => ({ ...r, author: user })),
            })),
            catchError(() => of({ user, currUser, reviews: [] }))
          );
        })
      );
    }),
    map(({ user, currUser, reviews }) => ({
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

  async logout() {
    if (this.leaving) return;
    this.leaving = true;
    const userId = this.userService.getId();
    // Signing out takes everything of the account off this browser, so what
    // the account has not saved yet would be lost
    const saved = await this.saves.flush();
    if (!this.userService.getId() && !this.losesUnsaved) {
      // The session ended first, so what is unsaved waits for the next sign-in
      this.router.navigate(['/']);
      return;
    }
    if (!saved && !this.losesUnsaved) {
      this.losesUnsaved = true;
      this.messageService.add({
        severity: 'warn',
        summary: 'Not logged out',
        detail:
          'Your last changes to your marks or plans are not saved. Log out again to lose them.',
        sticky: true,
      });
      // The second press of a double click is no answer to this
      setTimeout(() => (this.leaving = false), 1000);
      return;
    }
    const forget = () => {
      if (userId) this.saves.forget(userId);
      this.router.navigate(['/']);
    };
    this.userService
      .logout()
      .pipe(finalize(() => (this.leaving = false)))
      .subscribe({
        next: forget,
        error: () => {
          // The session had already ended, so the interceptor cleared it
          if (!this.userService.currentUserValue) {
            forget();
            return;
          }
          this.messageService.add({
            severity: 'error',
            summary: 'Not logged out',
            detail: 'Something went wrong. Please try again',
          });
        },
      });
  }

  deleteAccount() {
    const userId = this.userService.getId();
    if (!userId) return;

    this.userService.deleteAccount(userId).subscribe({
      next: () => {
        this.saves.forget(userId);
        this.router.navigate(['/']);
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
