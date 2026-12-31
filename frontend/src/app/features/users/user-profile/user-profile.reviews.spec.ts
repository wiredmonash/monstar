import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { ReviewCardComponent } from '@features/reviews/review-card/review-card.component';
import { emptyReview } from '@features/reviews/review.schema';
import { ReviewService } from '@features/reviews/review.service';
import { of, throwError } from 'rxjs';
import { AutoSaveService } from '@features/auto-save/auto-save.service';
import { UserService } from '../user.service';
import { ProfilePanelComponent } from './profile-panel/profile-panel.component';
import { UserProfileComponent } from './user-profile.component';

describe('UserProfileComponent review actions', () => {
  let fixture: ComponentFixture<UserProfileComponent>;

  const toast = () => {
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('.p-toast-message-error')
      ?.textContent;
  };

  beforeEach(() => {
    const fail = () => throwError(() => new Error('500'));
    TestBed.configureTestingModule({
      imports: [UserProfileComponent, NoopAnimationsModule],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { paramMap: of(convertToParamMap({})) },
        },
        {
          provide: UserService,
          useValue: {
            currentUser$: of(null),
            sessionAnswered$: of(true),
            removeReview: () => {},
          },
        },
        { provide: AutoSaveService, useValue: {} },
        {
          provide: ReviewService,
          useValue: { editReview: fail, deleteById: fail },
        },
      ],
    });
    TestBed.overrideComponent(UserProfileComponent, {
      remove: { imports: [ProfilePanelComponent, ReviewCardComponent] },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    fixture = TestBed.createComponent(UserProfileComponent);
    fixture.detectChanges();
  });

  it('says an edit was not saved', () => {
    fixture.componentInstance.onEditReview(emptyReview());
    expect(toast()).toContain('Review not saved');
  });

  it('says a review was not deleted', () => {
    fixture.componentInstance.onDeleteReview('r1');
    expect(toast()).toContain('Review not deleted');
  });

  it('keeps the focus on the page when a deleted review goes away', () => {
    const reviews = TestBed.inject(ReviewService);
    spyOn(reviews, 'deleteById').and.returnValue(of({}));

    fixture.componentInstance.onDeleteReview('r1');
    expect(document.activeElement?.className).toBe('right');
  });
});
