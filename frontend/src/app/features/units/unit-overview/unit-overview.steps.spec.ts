import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import {
  ComponentFixture,
  fakeAsync,
  TestBed,
  tick,
} from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { ReviewCardComponent } from '@features/reviews/review-card/review-card.component';
import { ReviewService } from '@features/reviews/review.service';
import { UserService } from '@features/users/user.service';
import { BehaviorSubject, delay, of } from 'rxjs';
import { GetUnitService } from '../get-unit.service';
import { AiOverviewComponent } from './ai-overview/ai-overview.component';
import { BetterHandbookReviewsComponent } from './better-handbook-reviews/better-handbook-reviews.component';
import { UnitOverviewComponent } from './unit-overview.component';
import { UnitReviewHeaderComponent } from './unit-review-header/unit-review-header.component';

describe('UnitOverviewComponent with many reviews', () => {
  const ANSWER = 50;
  const FRAME = 16;
  const params = (unitcode: string) => convertToParamMap({ unitcode });

  let reviews: { _id: string; createdAt: string }[];
  let reviewService: { savedId?: string; deleteById: () => unknown };
  let paramMap: BehaviorSubject<ReturnType<typeof params>>;
  let fixture: ComponentFixture<UnitOverviewComponent>;

  const shownAfter = (ms: number) => {
    tick(ms);
    fixture.detectChanges();
    return fixture.nativeElement.querySelectorAll('app-review-card').length;
  };
  const open = (windowHeight = 700) => {
    spyOnProperty(window, 'innerHeight').and.returnValue(windowHeight);
    fixture = TestBed.createComponent(UnitOverviewComponent);
    fixture.detectChanges();
    return shownAfter(ANSWER);
  };

  beforeEach(() => {
    reviews = Array.from({ length: 24 }, (_, i) => ({
      _id: `r${i}`,
      createdAt: '2026-03-02',
    }));
    reviewService = { deleteById: () => of(null) };
    paramMap = new BehaviorSubject(params('fit1045'));
    TestBed.configureTestingModule({
      imports: [UnitOverviewComponent, NoopAnimationsModule],
      providers: [
        { provide: ActivatedRoute, useValue: { paramMap } },
        {
          provide: GetUnitService,
          useValue: {
            getByUnitcode: (unitCode: string) =>
              of({ unitCode, avgOverallRating: 4, reviews }).pipe(
                delay(ANSWER)
              ),
          },
        },
        { provide: UserService, useValue: { removeReview: () => {} } },
        { provide: ReviewService, useValue: reviewService },
      ],
    });
    TestBed.overrideComponent(UnitOverviewComponent, {
      remove: {
        imports: [
          AiOverviewComponent,
          BetterHandbookReviewsComponent,
          ReviewCardComponent,
          UnitReviewHeaderComponent,
        ],
      },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
  });

  it('shows five at once and the others right after', fakeAsync(() => {
    expect(open()).toBe(5);
    const steps = [1, 2, 3, 4].map(() => shownAfter(FRAME));
    expect(steps).toEqual([10, 15, 20, 24]);
  }));

  it('starts with enough to fill a tall screen', fakeAsync(() => {
    expect(open(2100)).toBe(7);
    fixture.destroy();
  }));

  it('keeps them on the page when one is deleted', fakeAsync(() => {
    open();
    expect(shownAfter(4 * FRAME)).toBe(24);

    reviews = reviews.slice(0, 23);
    fixture.componentInstance.onDeleteReview('r23');
    expect(shownAfter(ANSWER)).toBe(23);
    fixture.destroy();
  }));

  it('starts over when another unit opens, and stops with the page', fakeAsync(() => {
    open();
    paramMap.next(params('fit1049'));
    expect(shownAfter(ANSWER)).toBe(5);
    expect(shownAfter(FRAME - 1)).toBe(5);
    expect(shownAfter(1)).toBe(10);
    fixture.destroy();
  }));

  it('shows them all at once when the form has just saved one', fakeAsync(() => {
    reviewService.savedId = 'r23';
    expect(open()).toBe(24);
  }));
});
