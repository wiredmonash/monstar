import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  AfterViewInit,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  OnDestroy,
  OnInit,
  TransferState,
  ViewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { GetUnitService } from '../get-unit.service';
import { ReviewService } from '@features/reviews/review.service';
import { UserService } from '@features/users/user.service';
import { SeoService } from '@shared/seo.service';
import {
  ICreateReview,
  IReview,
  IReviewAuthorPopulated,
  IUpdateReview,
} from '@features/reviews/review.schema';
import { IUnitDeeplyPopulated } from '../unit.schema';
import { MessageService } from 'primeng/api';
import { ScrollPanelModule } from 'primeng/scrollpanel';
import { SkeletonModule } from 'primeng/skeleton';
import { ToastModule } from 'primeng/toast';
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  EMPTY,
  exhaustMap,
  filter,
  map,
  Observable,
  of,
  shareReplay,
  startWith,
  switchMap,
  take,
  tap,
} from 'rxjs';
import { AiOverviewComponent } from './ai-overview/ai-overview.component';
import { byMostLikes } from '@features/reviews/review-order.helper';
import { ReviewCardComponent } from '@features/reviews/review-card/review-card.component';
import { UnitReviewHeaderComponent } from './unit-review-header/unit-review-header.component';
import { getUnitPageMeta } from './unit-overview.seo';
import { unitJsonLd } from './unit-json-ld';
import {
  keepPlaces,
  keepScrollPosition,
  takePrerenderedUnit,
} from './prerendered-unit.helper';
import { PlacedReview } from './prerendered-unit.types';

@Component({
  selector: 'app-unit-overview',
  standalone: true,
  imports: [
    ReviewCardComponent,
    UnitReviewHeaderComponent,
    AiOverviewComponent,
    ToastModule,
    SkeletonModule,
    ScrollPanelModule,
    CommonModule,
  ],
  providers: [MessageService],
  templateUrl: './unit-overview.component.html',
  styleUrl: './unit-overview.component.scss',
})
export class UnitOverviewComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('headerSkeleton') headerSkeleton!: ElementRef;
  @ViewChild('unitOverviewContainer') unitOverviewContainer!: ElementRef;

  isSplitView: boolean = false;
  splitViewMinWidth: number = 1414;

  private destroyRef = inject(DestroyRef);

  private resizeHandler = () => {
    this.isSplitView = window.innerWidth >= this.splitViewMinWidth;
    this.updateContainerHeight();
  };

  private getUnitService = inject(GetUnitService);
  private reviewService = inject(ReviewService);
  private messageService = inject(MessageService);
  private userService = inject(UserService);
  private seo = inject(SeoService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private transferState = inject(TransferState);

  // Whether this page arrived with the unit already in its HTML
  private isPrerendered = false;
  // Its reviews in the order of the HTML, until the visitor sorts or changes them
  private sentReviews: IReviewAuthorPopulated[] = [];
  private hasAnswer = false;

  loadFailed = false;

  private refreshReviews$ = new BehaviorSubject<void>(undefined);
  private sortCriteria$ = new BehaviorSubject<string>('most-likes');

  private unitCode$: Observable<string | null> = this.route.paramMap.pipe(
    map((params) => params.get('unitcode'))
  );

  private rawUnit$: Observable<IUnitDeeplyPopulated | null> = combineLatest([
    this.unitCode$,
    this.refreshReviews$,
  ]).pipe(
    map(([code, _]) => code),
    switchMap((code) => {
      this.loadFailed = false;
      if (!code) return of(null);

      const prerendered = takePrerenderedUnit(this.transferState, code);
      if (prerendered) {
        this.isPrerendered = true;
        this.sentReviews = [...prerendered.reviews].sort(byMostLikes);
        this.updateMetaTags(prerendered);
      }

      const populateReviews = true;
      const populateReviewsAuthor = true;
      const unit$ = this.getUnitService
        .getByUnitcode(code, populateReviews, populateReviewsAuthor)
        .pipe(
          // Review cards need an author, so do not count a review without one.
          // The server leaves them out of the HTML too (findForPage)
          map((unit) => ({
            ...unit,
            reviews: unit.reviews.filter((review) => review.author),
          })),
          tap((unit) => {
            this.hasAnswer = true;
            this.updateMetaTags(unit);
            // The visitor may have started reading the prerendered page
            if (!prerendered) {
              this.sentReviews = [];
              this.resetScrollPosition();
            } else if (this.isListBelowScreen()) this.sentReviews = [];
            this.updateContainerHeight();
          }),
          catchError((error: HttpErrorResponse) => {
            if (error.status === 404) {
              // Shows the 404 page without changing the address
              this.router.navigate(['/not-found'], {
                skipLocationChange: true,
              });
            } else {
              if (prerendered) return EMPTY; // Keeps what is on the page
              this.loadFailed = true;
            }
            return of(null);
          })
        );
      return prerendered ? unit$.pipe(startWith(prerendered)) : unit$;
    }),
    // A late 404 must not replace the page the visitor has moved on to
    takeUntilDestroyed(this.destroyRef),
    shareReplay(1)
  );

  unitData$: Observable<
    (IUnitDeeplyPopulated & { cards: PlacedReview[] }) | null
  > = combineLatest([this.rawUnit$, this.sortCriteria$]).pipe(
    map(([unit, criteria]) => {
      if (!unit) return null;
      const reviews = this.sortReviews(unit.reviews, criteria);
      return { ...unit, reviews, cards: keepPlaces(this.sentReviews, reviews) };
    })
  );

  ngOnInit(): void {
    this.seo.clear();
    this.isSplitView = window.innerWidth >= this.splitViewMinWidth;
  }

  ngAfterViewInit(): void {
    window.addEventListener('resize', this.resizeHandler);
    if (this.isPrerendered) keepScrollPosition(this.router);
  }

  ngOnDestroy(): void {
    window.removeEventListener('resize', this.resizeHandler);
    this.unitOverviewContainer.nativeElement.style.height = '';
    this.seo.clear();
  }

  setSort(criteria: string): void {
    // Before the API answers, its reviews still have to fit the order chosen
    this.sentReviews = this.hasAnswer
      ? []
      : this.sortReviews(this.sentReviews, criteria);
    this.sortCriteria$.next(criteria);
  }

  private sortReviews(
    reviews: IReviewAuthorPopulated[],
    criteria: string
  ): IReviewAuthorPopulated[] {
    const reviewsClone = [...reviews];

    switch (criteria) {
      case 'oldest':
        return reviewsClone.sort(
          (a, b) =>
            new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        );
      case 'recent':
        return reviewsClone.sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
      case 'lowest-rating':
        return reviewsClone.sort((a, b) => a.overallRating - b.overallRating);
      case 'highest-rating':
        return reviewsClone.sort((a, b) => b.overallRating - a.overallRating);
      case 'most-likes':
        return reviewsClone.sort(byMostLikes);
      case 'most-dislikes':
        return reviewsClone.sort(
          (a, b) => a.likes - a.dislikes - (b.likes - b.dislikes)
        );
      default:
        return reviewsClone;
    }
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

  onAddReview(review: ICreateReview) {
    this.unitCode$
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        take(1),
        filter((code) => code !== null),
        exhaustMap((unitCode) => {
          return this.reviewService.createReview(unitCode, review);
        }),
        tap((newReview: IReview) => {
          this.messageService.add({
            severity: 'success',
            summary: 'Review submitted!',
            detail: 'Review has been published publicly',
          });
          this.userService.addReview(newReview._id);
          this.refreshReviews$.next();
        })
      )
      .subscribe({
        error: () =>
          this.messageService.add({
            severity: 'error',
            summary: 'Review not posted',
            detail: 'Something went wrong. Please try again',
          }),
      });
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

  /* ------------------------------- UI updates ------------------------------- */

  /**
   * Updates unit overview container height
   *
   * Runs on window resize and component initialisation
   *
   * - If we're in split view we use 100vh
   * - If we have 1 review then we use 100vh minus the height of the navbar and
   * prevent scrolling.
   * - If we have more than 2 reviews, then we use 100% to grow to full height.
   */
  updateContainerHeight() {
    // Start of with 100vh to work with split view
    this.unitOverviewContainer.nativeElement.style.height = '100vh';

    // No change if we're in split view
    if (this.isSplitView) {
      this.unitOverviewContainer.nativeElement.style.height = '';
    } else {
      this.unitOverviewContainer.nativeElement.style.height = '100%';
      this.unitOverviewContainer.nativeElement.style.overflow = '';
    }
  }

  /** Whether the reviews can change without anything on the screen moving. */
  private isListBelowScreen(): boolean {
    const page: HTMLElement = this.unitOverviewContainer.nativeElement;
    const list = page.querySelector('.reviews-container');
    return !!list && list.getBoundingClientRect().top >= window.innerHeight;
  }

  /**
   * Reset scroll position on all possible containers
   */
  private resetScrollPosition(): void {
    // Reset main window scroll
    window.scrollTo(0, 0);
    document.body.scrollTop = 0;
    document.documentElement.scrollTop = 0;

    // Reset any scroll panels
    const scrollContainers = document.querySelectorAll(
      '.p-scrollpanel-content, .p-scrollpanel-wrapper'
    );
    scrollContainers.forEach((container) => {
      if (container instanceof HTMLElement) {
        container.scrollTop = 0;
      }
    });

    // Try to get the app's main content container
    const appContent = document.querySelector('app-root');
    if (appContent) {
      appContent.scrollTop = 0;
    }
  }

  /* -------------------------------- Meta tags ------------------------------- */

  updateMetaTags(unit: IUnitDeeplyPopulated): void {
    const { title, tags, url } = getUnitPageMeta(unit);

    // The canonical URL points at this unit (overrides the homepage default in
    // index.html) so Google indexes each unit page as its own page.
    this.seo.set(title, tags, url);
    this.seo.setJsonLd(unitJsonLd(unit, url));
  }
}
