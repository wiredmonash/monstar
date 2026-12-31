import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { ReviewCardComponent } from '@features/reviews/review-card/review-card.component';
import { emptyReview } from '@features/reviews/review.schema';
import { ReviewService } from '@features/reviews/review.service';
import { UserService } from '@features/users/user.service';
import { NEVER, of, throwError } from 'rxjs';
import { GetUnitService } from '../get-unit.service';
import { AiOverviewComponent } from './ai-overview/ai-overview.component';
import { UnitOverviewComponent } from './unit-overview.component';
import { UnitReviewHeaderComponent } from './unit-review-header/unit-review-header.component';

describe('UnitOverviewComponent review actions that fail', () => {
  let fixture: ComponentFixture<UnitOverviewComponent>;

  const toast = () => {
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('.p-toast-message-error')
      ?.textContent;
  };

  beforeEach(() => {
    const fail = () => throwError(() => new Error('500'));
    TestBed.configureTestingModule({
      imports: [UnitOverviewComponent, NoopAnimationsModule],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ unitcode: 'fit1045' })),
          },
        },
        { provide: GetUnitService, useValue: { getByUnitcode: () => NEVER } },
        { provide: UserService, useValue: {} },
        {
          provide: ReviewService,
          useValue: { createReview: fail, editReview: fail, deleteById: fail },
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

  it('says a new review was not posted', () => {
    fixture.componentInstance.onAddReview(emptyReview());
    expect(toast()).toContain('Review not posted');
  });

  it('says an edit was not saved', () => {
    fixture.componentInstance.onEditReview(emptyReview());
    expect(toast()).toContain('Review not saved');
  });

  it('says a review was not deleted', () => {
    fixture.componentInstance.onDeleteReview('r1');
    expect(toast()).toContain('Review not deleted');
  });
});
