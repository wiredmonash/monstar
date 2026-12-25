import { CommonModule, UpperCasePipe } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  inject,
  Input,
  NgZone,
  OnInit,
  ViewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { IUnitCardEnum } from '../enums';
import { PrimeNgSeverity } from './types';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';
import { UnitCardData } from '../unit.schema';
import { fullPeriodName, shortPeriodNames } from './teaching-periods';
import { TruncatePipe } from './truncate.pipe';

// The cards waiting to learn whether their chips fit
let unmeasured: UnitCardComponent[] = [];

@Component({
  selector: 'app-unit-card',
  standalone: true,
  imports: [
    UpperCasePipe,
    TruncatePipe,
    TooltipModule,
    CommonModule,
    RouterLink,
    TagModule,
  ],
  templateUrl: './unit-card.component.html',
  styleUrls: ['./unit-card.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnitCardComponent implements OnInit, AfterViewInit {
  // The approximate height of a single row in the chips rows
  readonly SINGLE_ROW_HEIGHT = 30;

  // Loading state of the card
  loading: boolean = true;

  // This unit's offerings, locations, and teaching periods
  @Input() unit: UnitCardData | undefined;
  offerings: NonNullable<UnitCardData['offerings']> = [];
  locations: string[] = [];
  teachingPeriods: string[] = [];
  // The chip a unit without offerings shows in place of its teaching periods
  noOfferingsLabel = '';
  // Chips container references for checking overflow
  @ViewChild('locationsRow') locationsRow!: ElementRef;
  @ViewChild('periodsRow') periodsRow!: ElementRef;

  // Overflow bools for locations and periods
  locationChipsOverflow = false;
  periodChipsOverflow = false;

  // Visible locations and periods
  visibleLocations: string[] = [];
  visiblePeriods: string[] = [];

  tagMapping: Record<
    IUnitCardEnum,
    { name: string; severity: PrimeNgSeverity; icon: string }
  > = {
    'most-reviews': { name: 'Popular', severity: 'info', icon: 'pi pi-star' },
    controversial: {
      name: 'Controversial',
      severity: 'danger',
      icon: 'pi pi-exclamation-triangle',
    },
    'wam-booster': {
      name: 'WAM Boost',
      severity: 'success',
      icon: 'pi pi-angle-double-up',
    },
  };

  private cdr = inject(ChangeDetectorRef);
  private zone = inject(NgZone);

  /* ---------------------------- Life cycle hooks ---------------------------- */

  async ngOnInit(): Promise<void> {
    await this.processUnitData();
  }

  ngAfterViewInit(): void {
    // Wait for the view to render before checking for overflow. All new cards
    // share one check, so the browser lays the page out once, not once a card
    if (unmeasured.push(this) > 1) return;
    this.zone.runOutsideAngular(() =>
      requestAnimationFrame(() => {
        const cards = unmeasured;
        unmeasured = [];
        cards
          .filter((card) => card.overflows())
          .forEach((card) => card.hideOverflow());
      })
    );
  }

  /* -------------------------- Unit data processing -------------------------- */

  /**
   * * Process Unit Data
   *
   * Processes the unit data to extract the offerings, locations, and teaching
   * periods.
   *
   * Time Complexity: O(n + mlog(m) + klog(k)) where
   * - n = number of offerings
   * - m = number of unique periods
   * - k = number of unique locations
   *
   * @async
   * @private
   * @returns {Promise<void>} A promise that resolves when the data has been processed.
   */
  private async processUnitData(): Promise<void> {
    // Check if the unit has offerings
    if (!this.unit?.offerings || this.unit.offerings.length === 0) {
      const year = this.unit?.handbookYear;
      this.noOfferingsLabel = this.unit?.discontinued
        ? 'Discontinued'
        : `No Offerings${year ? ` in ${year}` : ''}`;
      this.teachingPeriods = [this.noOfferingsLabel];
      this.locations = [];
      return;
    }

    // If the unit has offerings get them
    this.offerings = this.unit.offerings;

    // & Get the teaching periods of the offerings (no duplicates)
    this.teachingPeriods = shortPeriodNames(this.offerings);

    // & Get the locations of the offerings (no duplicates)
    this.locations = [
      ...new Set(this.offerings.map((offering) => offering.location)),
    ]
      // Sort by length first, then alphabetically
      .sort((a, b) => {
        const lengthDiff = a.length - b.length;
        return lengthDiff !== 0 ? lengthDiff : a.localeCompare(b);
      });
  }

  /* -------------- Teaching periods and locations helper methods ------------- */

  /**
   * Get original teaching period name given short name
   */
  getOriginalPeriodName(shortName: string): string {
    return fullPeriodName(shortName);
  }

  /**
   * Get Period Names Tooltip
   *
   * Gets the tooltip for the teaching periods with the original long names.
   *
   * @returns {String} The tooltip for the teaching periods.
   */
  getPeriodNamesTooltip(): string {
    const hiddenPeriods = this.teachingPeriods.filter(
      (p) => !this.visiblePeriods.includes(p)
    );
    return hiddenPeriods.sort().map(fullPeriodName).join('\n');
  }

  /** Reads whether either row of chips wraps, without changing anything. */
  private overflows(): boolean {
    const tooHigh = (row: ElementRef<HTMLElement>) =>
      row.nativeElement.offsetHeight > this.SINGLE_ROW_HEIGHT;
    this.locationChipsOverflow = tooHigh(this.locationsRow);
    this.periodChipsOverflow = tooHigh(this.periodsRow);
    return this.locationChipsOverflow || this.periodChipsOverflow;
  }

  /** Cuts rows that wrap down to the shortest location and two periods. */
  private hideOverflow() {
    this.visibleLocations = this.locations.slice(0, 1);
    this.visiblePeriods = this.teachingPeriods.slice(0, 2);
    this.cdr.detectChanges();
  }

  /* -------------------------- Basic helper methods -------------------------- */

  /** The icon of each of the five stars. */
  get stars(): string[] {
    const rating = this.unit!.avgOverallRating;
    return [1, 2, 3, 4, 5].map((star) =>
      star <= Math.floor(rating)
        ? 'star-fill'
        : star <= Math.ceil(rating)
          ? 'star-half'
          : 'star'
    );
  }

  // Returns the string to display for the number of reviews.
  getReviewsText(): string {
    return this.unit!.reviews.length > 1
      ? this.unit!.reviews.length + ' reviews'
      : this.unit!.reviews.length > 0
        ? '1 review'
        : 'No reviews';
  }
}
