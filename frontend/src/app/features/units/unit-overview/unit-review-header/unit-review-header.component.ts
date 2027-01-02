import { CommonModule } from '@angular/common';
import {
  Component,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { QuickRatingComponent } from '@features/reviews/quick-rating/quick-rating.component';
import { isStudent } from '@features/users/student.helper';
import { UserService } from '@features/users/user.service';
import { IUnitDeeplyPopulated } from '../../unit.schema';
import { IUser } from '@features/users/user.schema';
import { ButtonModule } from 'primeng/button';
import { KnobModule } from 'primeng/knob';
import { RippleModule } from 'primeng/ripple';
import { TooltipModule } from 'primeng/tooltip';
import { combineLatest, map, ReplaySubject } from 'rxjs';
import { GetUnitService } from '../../get-unit.service';
import { DropdownComponent } from '@shared/dropdown/dropdown.component';
import { ViewportService } from '@shared/viewport.service';
import { firstSemesterOf, isNewUnit } from '../../new-unit.helper';
import { countText, overallRatingOf } from '../../overall-rating.helper';

@Component({
  selector: 'app-unit-review-header',
  standalone: true,
  imports: [
    CommonModule,
    ButtonModule,
    FormsModule,
    TooltipModule,
    KnobModule,
    RippleModule,
    RouterLink,
    DropdownComponent,
    QuickRatingComponent,
  ],
  templateUrl: './unit-review-header.component.html',
  styleUrls: ['./unit-review-header.component.scss'],
})
export class UnitReviewHeaderComponent implements OnChanges {
  Math = Math;
  protected readonly countText = countText;
  protected readonly overallRatingOf = overallRatingOf;
  protected readonly isNewUnit = isNewUnit;
  protected readonly firstSemesterOf = firstSemesterOf;

  readonly unit$ = new ReplaySubject<IUnitDeeplyPopulated>(1);
  private _unit!: IUnitDeeplyPopulated;
  @Input({ required: true })
  set unit(value: IUnitDeeplyPopulated) {
    this._unit = value;
    this.unit$.next(value);
  }
  get unit() {
    return this._unit;
  }

  @Output() sortBy = new EventEmitter<string>();
  @Output() rated = new EventEmitter<number[]>();

  isUnitMapButtonEnabled: boolean = true;

  selectedSort: string = 'most-likes';
  sortOptions = [
    { label: 'Recent', value: 'recent' },
    { label: 'Oldest', value: 'oldest' },
    { label: 'Lowest Rating', value: 'lowest-rating' },
    { label: 'Highest Rating', value: 'highest-rating' },
    { label: 'Most Likes', value: 'most-likes' },
    { label: 'Most Dislikes', value: 'most-dislikes' },
  ];

  get viewportType() {
    return this.viewportService.type();
  }

  private userService = inject(UserService);
  private getUnitService = inject(GetUnitService);
  private router = inject(Router);
  private viewportService = inject(ViewportService);

  readonly userState$ = combineLatest([
    this.userService.currentUser$,
    this.unit$,
  ]).pipe(
    map(([user, unit]) => {
      const state: {
        user: IUser | null;
        hasReviewed: boolean;
        canRate: boolean;
      } = {
        user: null,
        hasReviewed: false,
        canRate: true,
      };
      if (!user) return state;

      state.hasReviewed = unit.reviews.some((r) => r.author?._id === user._id);
      state.canRate = !state.hasReviewed && isStudent(user);
      state.user = user;

      return state;
    })
  );

  ngOnChanges(changes: SimpleChanges): void {
    /**
     * Check if:
     * 1. The 'unit' property has changed.
     * 2. AND the new value is not null/undefined.
     * 3. AND EITHER:
     *  a. There was no previous value (first time the unit is set)
     *  b. OR the unit code has changed (it's a different unit)
     */
    if (
      changes['unit'] &&
      changes['unit'].currentValue &&
      (!changes['unit'].previousValue ||
        changes['unit'].currentValue.unitCode !==
          changes['unit'].previousValue.unitCode)
    ) {
      this.evaluateMapEligibility();
    }
  }

  protected detailedRating(average: number) {
    return overallRatingOf(this.unit).count && !this.unit.reviews.length
      ? '–'
      : average.toFixed(1);
  }

  /* ------------------------------- Validation ------------------------------- */

  /**
   * * Evaluate whether the unit qualifies for a map
   *
   * Asks the unit module whether the unit has prerequisites or is required by
   * other units, and enables or disables the unit map button accordingly.
   */
  evaluateMapEligibility(): void {
    this.getUnitService.hasMapData(this.unit).subscribe({
      next: (eligible) => {
        this.isUnitMapButtonEnabled = eligible;
      },
      error: (error) => {
        console.error(
          'UnitReviewHeader | Error whilst checking map eligibility:',
          error.error
        );
        this.isUnitMapButtonEnabled = false;
      },
    });
  }

  /* --------------------------------- Helpers -------------------------------- */

  writeReview() {
    this.router.navigate(['/unit', this.unit.unitCode, 'review'], {
      state: { back: true },
    });
  }

  navigateToUnitMap() {
    this.router.navigate(['/map', this.unit?.unitCode]);
  }

  /**
   * Uses the handbook the unit's data came from, which for a discontinued
   * unit is the last one that still has its page.
   */
  get handbookUrl() {
    return `https://handbook.monash.edu/${
      this.unit?.handbookYear ?? 'current'
    }/units/${this.unit?.unitCode}`;
  }
}
