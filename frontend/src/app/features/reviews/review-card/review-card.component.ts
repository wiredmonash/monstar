import {
  animate,
  state,
  style,
  transition,
  trigger,
} from '@angular/animations';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  inject,
  Input,
  OnInit,
  Output,
  ViewChild,
} from '@angular/core';
import { ReviewService } from '../review.service';
import { UserService } from '@features/users/user.service';
import {
  IReview,
  IReviewAuthorPopulated,
  IReviewFullyPopulated,
} from '../review.schema';
import { IUnit } from '@features/units/unit.schema';
import { ConfirmationService, MenuItem } from 'primeng/api';
import { BadgeModule } from 'primeng/badge';
import { ButtonModule } from 'primeng/button';
import { ConfirmPopup, ConfirmPopupModule } from 'primeng/confirmpopup';
import { Menu, MenuModule } from 'primeng/menu';
import { TooltipModule } from 'primeng/tooltip';
import { combineLatest, map, ReplaySubject } from 'rxjs';
import { HighlightUnitPipe } from '../highlight-unit.pipe';
import { RatingCirclesComponent } from '../rating-circles/rating-circles.component';
import { ViewportService } from '@shared/viewport.service';

@Component({
  selector: 'app-review-card',
  standalone: true,
  imports: [
    CommonModule,
    ConfirmPopupModule,
    ButtonModule,
    MenuModule,
    TooltipModule,
    BadgeModule,
    RatingCirclesComponent,
    HighlightUnitPipe,
    RouterLink,
  ],
  providers: [ConfirmationService],
  templateUrl: './review-card.component.html',
  styleUrl: './review-card.component.scss',
  animations: [
    // Fade in out animation for delete button
    trigger('fadeInOut', [
      state(
        'hidden',
        style({
          opacity: 0,
        })
      ),
      state(
        'visible',
        style({
          opacity: 1,
        })
      ),
      transition('hidden <=> visible', animate('300ms ease-in-out')),
    ]),
  ],
})
export class ReviewCardComponent implements OnInit, AfterViewInit {
  Math = Math;

  @Input() variant: 'default' | 'compact' | 'profile' = 'default';

  private review$ = new ReplaySubject<IReviewAuthorPopulated>(1);
  private _review: IReviewAuthorPopulated | IReviewFullyPopulated | undefined;
  @Input({ required: true })
  set review(value: IReviewAuthorPopulated) {
    this._review = value;
    this.review$.next(value);
  }
  get review(): IReviewAuthorPopulated | undefined {
    return this._review;
  }

  @Input({ required: true }) unit: IUnit | undefined;

  @Output() reviewDeleted = new EventEmitter<string>();

  @ViewChild(ConfirmPopup) confirmPopup!: ConfirmPopup;
  @ViewChild(Menu) menu!: Menu;

  @ViewChild('card') private card?: ElementRef<HTMLElement>;

  dropdownMenuItems: MenuItem[] | undefined;

  // Expand state
  expanded: boolean = false;

  liked: boolean = false;
  hoveringLike: boolean = false;
  likes: number = 0;
  // Disliking
  disliked: boolean = false;
  hoveringDislike: boolean = false;
  dislikes: number = 0;

  // Delete button visibility state
  deleteButtonState: 'visible' | 'hidden' = 'hidden';

  defaultProfileImg =
    'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSWwfGUCDwrZZK12xVpCOqngxSpn0BDpq6ewQ&s';

  get viewportType() {
    return this.viewportService.type();
  }

  private router = inject(Router);
  private userService = inject(UserService);
  private reviewService = inject(ReviewService);
  private confirmationService = inject(ConfirmationService);
  private viewportService = inject(ViewportService);

  readonly state$ = combineLatest([
    this.userService.currentUser$,
    this.review$,
  ]).pipe(
    map(([user, review]) => {
      if (!user) return null;
      if (!review) return null;
      return {
        reviewLikes: review.likes,
        reviewDislikes: review.dislikes,

        liked: user.likedReviews.includes(review._id) ?? false,
        disliked: user.dislikedReviews.includes(review._id) ?? false,
        isAuthor:
          user._id ===
          (typeof review.author === 'object'
            ? review.author._id
            : review.author),
        profileImg: review.author.profileImg,
        username: review.author.username,
      };
    })
  );

  ngOnInit(): void {
    this.dropdownMenuItems = [
      {
        label: 'Edit',
        icon: 'pi pi-pencil',
        command: () => this.edit(),
      },
      {
        label: 'Delete',
        icon: 'pi pi-trash',
        command: () => {
          this.confirmDeletion();
        },
      },
    ];
  }

  ngAfterViewInit() {
    // The student comes from the form, which just saved this review
    if (!this.review || this.reviewService.savedId !== this.review._id) return;
    this.reviewService.savedId = undefined;
    const card = this.card?.nativeElement;
    card?.scrollIntoView({ block: 'center', behavior: 'instant' });
    card?.focus({ preventScroll: true });
  }

  edit() {
    if (!this.review || !this.unit) return;
    this.router.navigate(
      ['/unit', this.unit.unitCode, 'review', this.review._id],
      { state: { back: true } }
    );
  }

  /* ----------------------------- Review deletion ---------------------------- */

  accept() {
    this.confirmPopup.accept();
  }
  reject() {
    this.confirmPopup.reject();
  }

  confirmDeletion() {
    // The menu closes on click, so the popup points at the button that opened it
    const target: HTMLElement = this.menu.target;
    this.confirmationService.confirm({
      target,
      message: 'Are you sure?',
      closeOnEscape: true,
      accept: () => {
        this.deleteReview();
      },
      reject: () => target.focus(),
    });
  }

  deleteReview() {
    if (!this.review) return;
    this.reviewDeleted.emit(this.review._id);
  }

  /* -------------------------- Liking and disliking -------------------------- */

  toggleReaction(reactionType: 'like' | 'dislike') {
    if (!this.review) return;
    const reviewId = this.review._id;
    // There is no rollback when nobody is signed in, and nothing to send
    const rollback = this.userService.toggleReaction(reviewId, reactionType);
    if (!rollback) return;

    this.reviewService.toggleReaction(reviewId, reactionType).subscribe({
      next: (updatedReview: IReview) => {
        this.review = {
          ...this.review,
          likes: updatedReview.likes,
          dislikes: updatedReview.dislikes,
        } as IReviewAuthorPopulated;
      },
      error: rollback,
    });
  }

  /* ----------------------------- Helper methods ----------------------------- */

  toggleExpand() {
    this.expanded = !this.expanded;
  }
}
