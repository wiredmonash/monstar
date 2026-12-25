import { Location, NgTemplateOutlet, UpperCasePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  OnInit,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { SEMESTER_GROUPS } from '@features/units/enums';
import { GetUnitService } from '@features/units/get-unit.service';
import { UserService } from '@features/users/user.service';
import { BASE_URL } from '@shared/constants';
import { DropdownComponent } from '@shared/dropdown/dropdown.component';
import { SeoService } from '@shared/seo.service';
import { MessageService } from 'primeng/api';
import { SkeletonModule } from 'primeng/skeleton';
import {
  catchError,
  distinctUntilChanged,
  EMPTY,
  filter,
  forkJoin,
  map,
  of,
  skip,
  switchMap,
  take,
} from 'rxjs';
import { RatingComponent } from '../rating/rating.component';
import { IMyReview, IUpdateReview, REVIEW_MAX_LENGTHS } from '../review.schema';
import { ReviewService } from '../review.service';
import {
  Answers,
  draftKey,
  dropDraft,
  readDraft,
  storeDraft,
} from './review-draft';

const FORBIDDEN = ['{', '}', '/', '>', '<', '+', '\\', '*'];

const toAnswers = (review?: IMyReview): Answers => ({
  title: review?.title ?? '',
  description: review?.description ?? '',
  semester: review?.semester ?? '',
  year: review ? String(review.year) : '',
  grade: review?.grade ?? '',
  contentRating: review?.contentRating ?? 0,
  facultyRating: review?.facultyRating ?? 0,
  relevancyRating: review?.relevancyRating ?? 0,
});

/** The page to write a review of a unit, or to edit your own. */
@Component({
  selector: 'app-review-form',
  standalone: true,
  imports: [
    DropdownComponent,
    FormsModule,
    NgTemplateOutlet,
    RatingComponent,
    SkeletonModule,
    UpperCasePipe,
  ],
  templateUrl: './review-form.component.html',
  styleUrl: './review-form.component.scss',
})
export class ReviewFormComponent implements OnInit {
  private params = inject(ActivatedRoute).snapshot.paramMap;
  unitCode = this.params.get('unitcode')!.toLowerCase();
  reviewId = this.params.get('reviewId');

  // Undefined while loading
  answers?: Answers;
  /** What the fields held before any typing. */
  private original = toAnswers();
  private saved?: IMyReview;
  private userId = '';

  loadFailed = false;
  draftRestored = false;
  submitted = false;
  saving = false;

  readonly maxLengths = REVIEW_MAX_LENGTHS;
  readonly semesters = SEMESTER_GROUPS;
  readonly years = Array.from({ length: 11 }, (_, ago) =>
    String(new Date().getFullYear() - ago)
  );

  readonly grades = [
    { label: 'Rather not say', value: '' },
    ...['HD', 'D', 'C', 'P', 'N'],
  ];

  private heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private injector = inject(Injector);
  private destroyRef = inject(DestroyRef);
  private destroyed = false;

  private location = inject(Location);
  private router = inject(Router);
  private seo = inject(SeoService);
  private getUnitService = inject(GetUnitService);
  private reviewService = inject(ReviewService);
  private userService = inject(UserService);
  private messageService = inject(MessageService);

  // A page of the app opened the form, so the browser can go back to it
  private canGoBack = !!this.navigationState.back;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.seo.clear();
    });
    afterNextRender(() => this.focusHeading());
  }

  private get navigationState() {
    return (this.location.getState() ?? {}) as { back?: boolean };
  }

  private get path() {
    return `/unit/${this.unitCode}/review${this.reviewId ? `/${this.reviewId}` : ''}`;
  }

  private get draftKey() {
    return draftKey(this.userId, this.reviewId ?? this.unitCode);
  }

  /* --------------------------------- Loading -------------------------------- */

  ngOnInit() {
    this.seo.set(
      `Review for ${this.unitCode.toUpperCase()}`,
      { robots: 'noindex' },
      BASE_URL + this.path
    );

    this.userService.currentUser$
      .pipe(
        map((user) => user?._id),
        distinctUntilChanged(),
        switchMap((userId) => {
          this.answers = undefined;
          this.loadFailed = false;
          return userId ? this.load(userId) : this.signIn();
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((reviews) => this.start(reviews));
  }

  private load(userId: string) {
    this.userId = userId;
    return forkJoin({
      reviews: this.reviewService.getMyReviews(),
      // Fails for a unit that does not exist. An edit finds that out below
      unit: this.reviewId
        ? of(null)
        : this.getUnitService.getByUnitcode(this.unitCode, false, false),
    }).pipe(
      map(({ reviews, unit }) => {
        // The API has lists at addresses like /units/popular
        if (unit && unit.unitCode?.toLowerCase() !== this.unitCode)
          throw new HttpErrorResponse({ status: 404 });
        return reviews;
      }),
      catchError((error: HttpErrorResponse) => {
        if (error.status === 404) this.showNotFound();
        else this.loadFailed = true;
        return EMPTY;
      })
    );
  }

  private start(reviews: IMyReview[]) {
    const mine = reviews.filter((r) => r.unit?.unitCode === this.unitCode);
    this.saved = mine.find((r) => r._id === this.reviewId);

    if (this.reviewId && !this.saved) {
      this.showNotFound();
      return;
    }
    if (!this.reviewId && mine.length) {
      this.router.navigate([this.path, mine[0]._id], {
        replaceUrl: true,
        state: this.navigationState,
      });
      return;
    }

    this.original = toAnswers(this.saved);
    const draft = readDraft(this.draftKey, this.original);
    this.draftRestored = !!draft;
    this.answers = { ...this.original, ...draft };
  }

  /**
   * No user can also mean that the session check has not finished, so this asks
   * the server. A user in the answer reaches currentUser$, which ends this.
   */
  private signIn() {
    return this.userService.validateSession().pipe(
      catchError(() => of(null)),
      switchMap((user) => {
        if (!user)
          this.router.navigate(['/auth'], {
            replaceUrl: true,
            state: { ...this.navigationState, returnTo: this.path },
          });
        return EMPTY;
      })
    );
  }

  /** Shows the 404 page without changing the address. */
  private showNotFound() {
    this.router.navigate(['/not-found'], { skipLocationChange: true });
  }

  /* ---------------------------------- Draft --------------------------------- */

  keepDraft() {
    if (this.answers) storeDraft(this.draftKey, this.answers, this.original);
  }

  discardDraft() {
    dropDraft(this.draftKey);
    this.answers = { ...this.original };
    this.draftRestored = false;
    this.submitted = false;
    this.focusHeading(); // The button goes away
  }

  /* ------------------------------- Validation ------------------------------- */

  findErrors(): Partial<Record<keyof Answers, string>> {
    if (!this.answers) return {};
    const { semester, year } = this.answers;
    const missing = (answer: string, error: string) =>
      this.submitted && !answer.trim() ? error : undefined;
    return {
      title:
        this.textError('title') ?? missing(this.answers.title, 'Add a title'),
      description:
        this.textError('description') ??
        missing(this.answers.description, 'Add a description'),
      semester: missing(semester, 'Pick a semester'),
      year: missing(year, 'Pick a year'),
    };
  }

  /** An old review may keep what it already has, as long as nothing is added. */
  private textError(field: 'title' | 'description') {
    const text = this.answers![field];
    const before = this.original[field];
    const added = FORBIDDEN.filter(
      (char) => text.includes(char) && !before.includes(char)
    );
    if (added.length) return `Remove ${added.join(' ')}`;
    if (text !== before && text.length > this.maxLengths[field])
      return 'Too long';
    return undefined;
  }

  /* ---------------------------------- Saving --------------------------------- */

  submit() {
    if (this.saving || !this.answers) return;
    this.submitted = true;
    if (Object.values(this.findErrors()).some(Boolean)) {
      afterNextRender(() => this.focusFirstError(), {
        injector: this.injector,
      });
      return;
    }

    this.saving = true;
    this.messageService.clear(); // An earlier failure
    const review = this.toReview(this.answers);
    const { draftKey, reviewId } = this;
    const request = reviewId
      ? this.reviewService.editReview(review).pipe(map(() => reviewId))
      : this.reviewService
          .createReview(this.unitCode, review)
          .pipe(map(({ _id }) => _id));

    // Goes on when the student leaves the page meanwhile
    request.subscribe({
      next: (id) => {
        dropDraft(draftKey);
        if (!reviewId) this.userService.addReview(id);
        this.messageService.add(
          reviewId
            ? {
                severity: 'success',
                summary: 'Review updated!',
                detail: 'Your changes have been saved',
              }
            : {
                severity: 'success',
                summary: 'Review submitted!',
                detail: 'Review has been published publicly',
              }
        );
        if (this.destroyed) return;
        this.showOnNextPage(id);
        this.leave();
      },
      error: ({ status }: HttpErrorResponse) => {
        this.saving = false;
        this.messageService.add({
          severity: 'error',
          summary: reviewId ? 'Review not saved' : 'Review not posted',
          detail:
            status === 409
              ? 'You have already reviewed this unit'
              : 'Something went wrong. Please try again',
        });
      },
    });
  }

  /** The card of the review shows itself, unless the student goes elsewhere. */
  private showOnNextPage(id: string) {
    this.reviewService.savedId = id;
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        skip(1),
        take(1)
      )
      .subscribe(() => (this.reviewService.savedId = undefined));
  }

  private toReview(answers: Answers): IUpdateReview {
    const ratings = [
      answers.relevancyRating,
      answers.facultyRating,
      answers.contentRating,
    ].filter((rating) => rating > 0);
    const sum = ratings.reduce((total, rating) => total + rating, 0);

    return {
      ...answers,
      _id: this.reviewId ?? '',
      author: this.userId,
      semester: answers.semester as IUpdateReview['semester'],
      year: Number(answers.year),
      // Sent only when it changed, so that no edit can lose it by accident
      grade:
        answers.grade === this.original.grade
          ? undefined
          : ((answers.grade || null) as IUpdateReview['grade']),
      overallRating: ratings.length
        ? Number((sum / ratings.length).toFixed(1))
        : (this.saved?.overallRating ?? 0),
    };
  }

  /** Back to the unit page or the profile, wherever the form was opened. */
  leave() {
    if (this.canGoBack) this.location.back();
    else
      this.router.navigate(['/unit', this.unitCode], {
        replaceUrl: true,
      });
  }

  /* ---------------------------------- Focus --------------------------------- */

  private focusHeading() {
    this.heading().nativeElement.focus({ preventScroll: true });
  }

  private focusFirstError() {
    const block = this.host.nativeElement.querySelector('.block.invalid');
    block?.scrollIntoView({ block: 'center', behavior: 'instant' });
    block
      ?.querySelector<HTMLElement>('input, textarea, button')
      ?.focus({ preventScroll: true });
  }
}
