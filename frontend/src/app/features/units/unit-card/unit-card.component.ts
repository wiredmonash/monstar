import { CommonModule } from '@angular/common';
import {
  afterNextRender,
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  inject,
  Injector,
  Input,
  OnInit,
  ViewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { IUnitCardEnum } from '../enums';
import { Tag, TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';
import { firstSemesterOf, isNewUnit, isTakeTwo } from '../new-unit.helper';
import { overallRatingOf, starsOf } from '../overall-rating.helper';
import { UnitCardData } from '../unit.schema';
import { fullPeriodName, shortPeriodNames } from './teaching-periods';
import { TruncatePipe } from './truncate.pipe';

@Component({
  selector: 'app-unit-card',
  standalone: true,
  imports: [TruncatePipe, TooltipModule, CommonModule, RouterLink, TagModule],
  templateUrl: './unit-card.component.html',
  styleUrls: ['./unit-card.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnitCardComponent implements OnInit, AfterViewInit {
  // The approximate height of a single row in the chips rows
  readonly SINGLE_ROW_HEIGHT = 30;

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
    { name: string; severity: Tag['severity']; icon: string }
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
  private injector = inject(Injector);

  /* ---------------------------- Life cycle hooks ---------------------------- */

  ngOnInit(): void {
    this.processUnitData();
  }

  ngAfterViewInit(): void {
    afterNextRender(
      {
        earlyRead: () => this.overflows(),
        write: (overflows) => {
          if (overflows) this.hideOverflow();
        },
      },
      { injector: this.injector }
    );
  }

  /* -------------------------- Unit data processing -------------------------- */

  private processUnitData(): void {
    if (!this.unit?.offerings || this.unit.offerings.length === 0) {
      const year = this.unit?.handbookYear;
      this.noOfferingsLabel = this.unit?.discontinued
        ? 'Discontinued'
        : `No Offerings${year ? ` in ${year}` : ''}`;
      this.teachingPeriods = [this.noOfferingsLabel];
      this.locations = [];
      return;
    }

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

  private overflows(): boolean {
    const tooHigh = (row: ElementRef<HTMLElement>) =>
      row.nativeElement.offsetHeight > this.SINGLE_ROW_HEIGHT;
    this.locationChipsOverflow = tooHigh(this.locationsRow);
    this.periodChipsOverflow = tooHigh(this.periodsRow);
    return this.locationChipsOverflow || this.periodChipsOverflow;
  }

  private hideOverflow() {
    this.visibleLocations = this.locations.slice(0, 1);
    this.visiblePeriods = this.teachingPeriods.slice(0, 2);
    this.cdr.detectChanges();
  }

  /* -------------------------- Basic helper methods -------------------------- */

  get overall() {
    return overallRatingOf(this.unit!);
  }

  get stars(): string[] {
    return starsOf(this.overall.average);
  }

  get isNew() {
    return isNewUnit(this.unit!);
  }

  get isTakeTwo() {
    return isTakeTwo(this.unit!);
  }

  takeTwoText() {
    const older = this.unit?.tookOver?.from ?? [];
    const [first, second] = older.map((code) => code.toUpperCase());
    const others = older.length > 2 ? `${older.length - 1} others` : second;
    return `Took over from ${first}${others ? ` and ${others}` : ''}`;
  }

  newUnitText() {
    const semester = firstSemesterOf(this.offerings);
    return `New in ${semester ? `semester ${semester}, ` : ''}${this.unit?.newIn}`;
  }

  getReviewsText(): string {
    const { count } = this.overall;
    return count > 1
      ? count + ' reviews'
      : count > 0
        ? '1 review'
        : 'No reviews';
  }
}
