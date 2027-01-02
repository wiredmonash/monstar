import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { ReviewCardComponent } from '@features/reviews/review-card/review-card.component';
import { ReviewService } from '@features/reviews/review.service';
import { UserService } from '@features/users/user.service';
import { of, Subject, throwError } from 'rxjs';
import { GetUnitService } from '../get-unit.service';
import { IUnitDeeplyPopulated } from '../unit.schema';
import { AiOverviewComponent } from './ai-overview/ai-overview.component';
import { UnitOverviewComponent } from './unit-overview.component';
import { UnitReviewHeaderComponent } from './unit-review-header/unit-review-header.component';

describe('UnitOverviewComponent and its reviews', () => {
  let fixture: ComponentFixture<UnitOverviewComponent>;
  let unit: Subject<Partial<IUnitDeeplyPopulated>>;

  const toast = () => {
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('.p-toast-message-error')
      ?.textContent;
  };

  beforeEach(() => {
    const fail = () => throwError(() => new Error('500'));
    unit = new Subject();
    TestBed.configureTestingModule({
      imports: [UnitOverviewComponent, NoopAnimationsModule],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ unitcode: 'fit1045' })),
          },
        },
        { provide: GetUnitService, useValue: { getByUnitcode: () => unit } },
        { provide: UserService, useValue: {} },
        {
          provide: ReviewService,
          useValue: {
            deleteById: fail,
            getBetterHandbookReviews: () => of([]),
          },
        },
      ],
    });
    TestBed.overrideComponent(UnitOverviewComponent, {
      remove: {
        imports: [
          AiOverviewComponent,
          ReviewCardComponent,
          UnitReviewHeaderComponent,
        ],
      },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    fixture = TestBed.createComponent(UnitOverviewComponent);
    fixture.detectChanges();
  });

  it('says a review was not deleted', () => {
    fixture.componentInstance.onDeleteReview('r1');
    expect(toast()).toContain('Review not deleted');
  });

  it('shows what the handbook says, until the unit leaves the handbook', () => {
    const facts = (discontinued: boolean) => {
      unit.next({
        unitCode: 'fit1045',
        reviews: [],
        requisites: {
          permission: false,
          prohibitions: [],
          corequisites: [],
          prerequisites: [],
          cpRequired: 0,
        },
        handbookYear: 2027,
        discontinued,
      });
      fixture.detectChanges();
      return fixture.nativeElement.querySelector('app-unit-facts');
    };

    expect(facts(false)).not.toBeNull();
    expect(facts(true)).toBeNull();
  });

  it('asks for the first review of a new unit', () => {
    const newIn = new Date().getFullYear();
    unit.next({
      unitCode: 'law4575',
      name: 'Outer space law',
      reviews: [],
      newIn,
    });
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    expect(page.textContent).toContain('The first review cuts the ribbon');
    expect(page.textContent).not.toContain('No reviews for this unit');
  });

  it('points to the older unit until someone reviews the newer one', () => {
    const page: HTMLElement = fixture.nativeElement;
    const show = (changes: Partial<IUnitDeeplyPopulated>) => {
      unit.next({
        unitCode: 'fit3234',
        name: 'Data structures and algorithms 2',
        reviews: [],
        tookOver: { year: 2027, from: ['fit2004'] },
        ...changes,
      });
      fixture.detectChanges();
      return page.querySelector('app-take-two h2')?.textContent;
    };

    expect(show({})).toBe('FIT3234 took over from FIT2004');
    expect(page.textContent).not.toContain('No reviews for this unit');
    expect(show({ betterHandbookRatings: [4] })).toBeUndefined();
  });
});
