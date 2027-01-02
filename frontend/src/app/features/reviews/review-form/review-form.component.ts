import {
  DOCUMENT,
  Location,
  NgTemplateOutlet,
  UpperCasePipe,
} from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Semester, SEMESTER_GROUPS } from '@features/units/enums';
import { GetUnitService } from '@features/units/get-unit.service';
import { UserService } from '@features/users/user.service';
import { BASE_URL } from '@shared/constants';
import { DropdownComponent } from '@shared/dropdown/dropdown.component';
import { SeoService } from '@shared/seo.service';
import { MessageService } from 'primeng/api';
import {
  catchError,
  distinctUntilChanged,
  EMPTY,
  forkJoin,
  map,
  of,
  skip,
  switchMap,
} from 'rxjs';
import { RatingComponent } from '../rating/rating.component';
import {
  IReviewFullyPopulated,
  IUpdateReview,
  REVIEW_MAX_LENGTHS,
} from '../review.schema';
import { ReviewService } from '../review.service';
import {
  draftKey,
  dropDraft,
  readDraft,
  storeDraft,
} from './review-draft.helper';
import { Answers } from './review-form.types';

const FORBIDDEN = ['{', '}', '/', '>', '<', '+', '\\', '*'];

const [COMMON, ...OTHERS] = SEMESTER_GROUPS;

const QUESTIONS = [
  {
    field: 'semester',
    name: 'Semester',
    text: 'What semester did you take this unit?',
    missing: 'Pick a semester',
    picture: 'emotes/emote-default-640.webp',
  },
  {
    field: 'year',
    name: 'Year',
    text: 'What year did you take this unit?',
    missing: 'Pick a year',
    picture: 'emotes/emote-study-256.webp',
  },
  {
    field: 'contentRating',
    name: 'Enjoyment',
    text: 'How much did you enjoy this unit?',
    missing: 'Pick a rating',
    picture: 'art/ice-cream.svg',
  },
  {
    field: 'facultyRating',
    name: 'Simplicity',
    text: 'How manageable was the unit content?',
    missing: 'Pick a rating',
    picture: 'art/kettlebell.svg',
  },
  {
    field: 'relevancyRating',
    name: 'Usefulness',
    text: 'How useful was it for your future career or studies?',
    missing: 'Pick a rating',
    picture: 'art/pocket-tool.svg',
  },
  {
    field: 'description',
    name: 'Your review',
    text: 'Describe your experience with this unit',
    missing: 'Add a description',
    picture: 'emotes/emote-study-256.webp',
    maxLength: REVIEW_MAX_LENGTHS.description,
  },
  {
    field: 'title',
    name: 'Title',
    text: 'Give your review a title',
    missing: 'Add a title',
    picture: 'emotes/emote-nerd-256.webp',
    maxLength: REVIEW_MAX_LENGTHS.title,
  },
] as const;

const toAnswers = (review?: IReviewFullyPopulated): Answers => ({
  title: review?.title ?? '',
  description: review?.description ?? '',
  semester: review?.semester ?? '',
  year: review ? String(review.year) : '',
  contentRating: review?.contentRating ?? 0,
  facultyRating: review?.facultyRating ?? 0,
  relevancyRating: review?.relevancyRating ?? 0,
});

@Component({
  selector: 'app-review-form',
  standalone: true,
  imports: [
    DropdownComponent,
    FormsModule,
    NgTemplateOutlet,
    RatingComponent,
    UpperCasePipe,
  ],
  templateUrl: './review-form.component.html',
  styleUrl: './review-form.component.scss',
  host: { '(window:resize)': 'measure()' },
})
export class ReviewFormComponent implements OnInit {
  private route = inject(ActivatedRoute);
  unitCode = (this.route.snapshot.paramMap.get('unitcode') ?? '').toLowerCase();
  reviewId = this.route.snapshot.paramMap.get('reviewId');

  readonly questions = QUESTIONS;
  readonly semesters = COMMON.items;
  readonly otherSemesters = OTHERS;
  readonly years = Array.from({ length: 11 }, (_, ago) =>
    String(new Date().getFullYear() - ago)
  );

  step = signal(this.reviewId ? QUESTIONS.length : 0);
  private furthestStep = 0;

  answers = signal<Answers | undefined>(undefined);
  private original = toAnswers();
  private saved?: IReviewFullyPopulated;
  private userId = '';

  loadFailed = signal(false);
  draftRestored = signal(false);
  nextPressed = signal(false);
  saving = signal(false);
  isLong = signal(false);
  expanded = signal(false);

  otherSemester = computed(() => {
    const semester = this.answers()?.semester;
    return COMMON.items.some((item) => item === semester) ? '' : semester;
  });

  error = computed(() => {
    const question = QUESTIONS.at(this.step());
    const problem = question && this.problemWith(question);
    return problem !== question?.missing || this.nextPressed() ? problem : '';
  });

  count = computed(() => {
    const question = QUESTIONS.at(this.step());
    if (!question || !('maxLength' in question)) return '';
    const { field, maxLength } = question;
    const length = this.answers()?.[field].length ?? 0;
    return length >= maxLength * 0.9
      ? `${length} of ${maxLength} characters`
      : '';
  });

  private words = viewChild<ElementRef<HTMLElement>>('words');
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private injector = inject(Injector);
  private destroyRef = inject(DestroyRef);
  private destroyed = false;

  private document = inject(DOCUMENT);
  private location = inject(Location);
  private router = inject(Router);
  private seo = inject(SeoService);
  private getUnitService = inject(GetUnitService);
  private reviewService = inject(ReviewService);
  private userService = inject(UserService);
  private messageService = inject(MessageService);

  private canGoBack = !!this.navigationState.back;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.seo.clear();
    });
    this.route.paramMap
      .pipe(skip(1), takeUntilDestroyed())
      .subscribe(() => this.document.location.reload());
  }

  private get navigationState(): { back?: unknown } {
    return this.location.getState() ?? {};
  }

  private get path() {
    return `/unit/${this.unitCode}/review${this.reviewId ? `/${this.reviewId}` : ''}`;
  }

  private get draftKey() {
    return draftKey(this.userId, this.reviewId ?? this.unitCode);
  }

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
          this.answers.set(undefined);
          this.loadFailed.set(false);
          return userId ? this.load(userId) : this.signIn();
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((reviews) => this.start(reviews));
  }

  private load(userId: string) {
    this.userId = userId;
    return forkJoin({
      reviews: this.reviewService.getReviewsByUser(userId),
      unit: this.reviewId
        ? of(null)
        : this.getUnitService.getByUnitcode(this.unitCode, false, false),
    }).pipe(
      map(({ reviews }) => reviews),
      catchError((error: HttpErrorResponse) => {
        if (error.status === 404) this.showNotFound();
        else this.loadFailed.set(true);
        return EMPTY;
      })
    );
  }

  private start(reviews: IReviewFullyPopulated[]) {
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
    this.begin(readDraft(this.draftKey, this.original));
  }

  private begin(draft: Partial<Answers> | null) {
    const answers = { ...this.original, ...draft };
    const lastAnswered = QUESTIONS.map(
      ({ field }) => !!answers[field]
    ).lastIndexOf(true);

    this.answers.set(answers);
    this.furthestStep = 0;
    this.open(this.saved ? QUESTIONS.length : Math.max(lastAnswered, 0));
    this.draftRestored.set(!!draft);
  }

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

  private showNotFound() {
    this.router.navigate(['/not-found'], { skipLocationChange: true });
  }

  open(step: number) {
    if (this.saving()) return;
    this.step.set(step);
    this.furthestStep = Math.max(this.furthestStep, step);
    this.nextPressed.set(false);
    this.draftRestored.set(false);
    this.expanded.set(false);
    afterNextRender(
      () => {
        this.measure();
        this.focusPage();
      },
      { injector: this.injector }
    );
  }

  next() {
    this.nextPressed.set(true);
    if (this.error()) this.focusPage();
    else this.open(Math.max(this.step() + 1, this.furthestStep));
  }

  answer<Field extends keyof Answers>(field: Field, value: Answers[Field]) {
    const answers = this.answers();
    if (!answers) return;
    const changed = { ...answers, [field]: value };
    this.answers.set(changed);
    this.draftRestored.set(false);
    storeDraft(this.draftKey, changed, this.original);
  }

  discardDraft() {
    dropDraft(this.draftKey);
    this.begin(null);
  }

  litStars({ field }: (typeof QUESTIONS)[number]) {
    const answer = this.answers()?.[field];
    return typeof answer === 'number' ? Math.ceil(answer) : null;
  }

  measure() {
    const words = this.words()?.nativeElement;
    if (!words || this.expanded()) return;
    this.isLong.set(words.scrollHeight > words.clientHeight + 4);
  }

  private focusPage() {
    const page = this.host.nativeElement.querySelector('.open');
    const field = page?.querySelector<HTMLElement>('input, textarea');
    const canType =
      field?.matches('.text') && matchMedia('(pointer: fine)').matches;
    const target =
      this.error() || canType ? field : page?.querySelector<HTMLElement>('h1');
    target?.focus({ preventScroll: !this.error() });
  }

  private problemWith(question: (typeof QUESTIONS)[number]) {
    const answer = this.answers()?.[question.field];
    const before = this.original[question.field];
    if (this.saved && answer === before) return '';
    if (typeof answer !== 'string') return answer ? '' : question.missing;
    if (!answer.trim()) return question.missing;

    const added = FORBIDDEN.filter(
      (char) => answer.includes(char) && !String(before).includes(char)
    );
    if (added.length) return `Remove ${added.join(' ')}`;
    return 'maxLength' in question && answer.length > question.maxLength
      ? 'Too long'
      : '';
  }

  submit() {
    const answers = this.answers();
    if (this.saving() || !answers) return;
    const { semester } = answers;
    const wrong = QUESTIONS.findIndex((question) => this.problemWith(question));
    if (!semester || wrong >= 0) {
      this.open(Math.max(wrong, 0));
      this.nextPressed.set(true);
      return;
    }

    this.saving.set(true);
    this.messageService.clear();
    const review = this.toReview(answers, semester);
    const { draftKey, reviewId } = this;
    const request = reviewId
      ? this.reviewService.editReview(review).pipe(map(() => reviewId))
      : this.reviewService
          .createReview(this.unitCode, review)
          .pipe(map(({ _id }) => _id));

    request.subscribe({
      next: (id) => {
        dropDraft(draftKey);
        if (!reviewId) {
          this.userService.addReview(id);
          this.userService.setQuickRating(this.unitCode, 0);
        }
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
        this.reviewService.savedId = id;
        this.leave();
      },
      error: ({ status }: HttpErrorResponse) => {
        this.saving.set(false);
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

  private toReview(answers: Answers, semester: Semester): IUpdateReview {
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
      semester,
      year: Number(answers.year),
      overallRating: ratings.length
        ? Number((sum / ratings.length).toFixed(1))
        : (this.saved?.overallRating ?? 0),
    };
  }

  exit() {
    if (!this.saving() && readDraft(this.draftKey, this.original))
      this.messageService.add({
        severity: 'success',
        summary: 'Draft saved',
        detail: this.reviewId
          ? 'Your review stays as it was until you save the changes'
          : 'You can finish it later in this browser',
      });
    this.leave();
  }

  leave() {
    if (this.canGoBack) this.location.back();
    else
      this.router.navigate(['/unit', this.unitCode], {
        replaceUrl: true,
      });
  }
}
