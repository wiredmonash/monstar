import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { ReviewService } from '@features/reviews/review.service';
import { UserService } from '@features/users/user.service';
import { BehaviorSubject, delay, of } from 'rxjs';
import { GetUnitService } from '../get-unit.service';
import { AiOverviewComponent } from './ai-overview/ai-overview.component';
import { BetterHandbookReviewsComponent } from './better-handbook-reviews/better-handbook-reviews.component';
import { UnitOverviewComponent } from './unit-overview.component';
import { UnitReviewHeaderComponent } from './unit-review-header/unit-review-header.component';

describe('UnitOverviewComponent columns', () => {
  it('go back to the top when another unit opens', fakeAsync(() => {
    const params = (unitcode: string) => convertToParamMap({ unitcode });
    const paramMap = new BehaviorSubject(params('fit1045'));
    TestBed.configureTestingModule({
      imports: [UnitOverviewComponent, NoopAnimationsModule],
      providers: [
        { provide: ActivatedRoute, useValue: { paramMap } },
        {
          provide: GetUnitService,
          useValue: {
            getByUnitcode: (unitCode: string) =>
              of({ unitCode, avgOverallRating: 0, reviews: [] }).pipe(delay(0)),
          },
        },
        { provide: UserService, useValue: {} },
        { provide: ReviewService, useValue: {} },
      ],
    });
    TestBed.overrideComponent(UnitOverviewComponent, {
      remove: {
        imports: [
          AiOverviewComponent,
          BetterHandbookReviewsComponent,
          UnitReviewHeaderComponent,
        ],
      },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    const fixture = TestBed.createComponent(UnitOverviewComponent);
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    const columns = Array.from<HTMLElement>(
      fixture.nativeElement.querySelectorAll('.scroll-area')
    );
    const scrolled = () => columns.map((column) => column.scrollTop);
    for (const column of columns) {
      column.style.height = '20px';
      column.style.overflow = 'auto';
      column.scrollTop = 30;
    }
    expect(scrolled()).toEqual([30, 30]);

    paramMap.next(params('fit1049'));
    tick();
    expect(scrolled()).toEqual([0, 0]);
  }));
});
