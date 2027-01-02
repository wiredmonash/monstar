import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { IUnit } from '@features/units/unit.schema';
import { IUser } from '@features/users/user.schema';
import { UserService } from '@features/users/user.service';
import { BehaviorSubject } from 'rxjs';
import { IReviewAuthorPopulated } from '../review.schema';
import { ReviewService } from '../review.service';
import { ReviewCardComponent } from './review-card.component';

const author = {
  _id: 'u1',
  username: 'abcd0001',
  likedReviews: [] as string[],
  dislikedReviews: [] as string[],
} as IUser;

const review = {
  _id: 'r1',
  title: 'Good unit',
  description: 'Saved text',
  semester: 'First semester',
  year: 2026,
  overallRating: 4,
  relevancyRating: 4,
  facultyRating: 4,
  contentRating: 4,
  likes: 0,
  dislikes: 0,
  author,
  updatedAt: '2026-01-01T00:00:00.000Z' as unknown as Date,
} as IReviewAuthorPopulated;

describe('ReviewCardComponent', () => {
  let fixture: ComponentFixture<ReviewCardComponent>;
  let component: ReviewCardComponent;
  let currentUser$: BehaviorSubject<IUser | null>;
  let deleted: string[];

  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const trigger = () =>
    fixture.nativeElement.querySelector('.top-right-button') as HTMLElement;

  const popup = () => document.querySelector('.p-confirm-popup');

  const popupButton = (label: string) =>
    Array.from(popup()?.querySelectorAll('button') ?? []).find(
      (button) => button.textContent?.trim() === label
    );

  const pickFromMenu = async (label: string) => {
    trigger().click();
    await settle();
    Array.from(document.querySelectorAll<HTMLElement>('.p-menuitem-link'))
      .find((link) => link.textContent?.trim() === label)
      ?.click();
    await settle();
  };
  const pickDelete = () => pickFromMenu('Delete');

  beforeEach(async () => {
    currentUser$ = new BehaviorSubject<IUser | null>(author);
    TestBed.configureTestingModule({
      imports: [ReviewCardComponent, NoopAnimationsModule],
      providers: [
        provideRouter([]),
        { provide: UserService, useValue: { currentUser$ } },
        { provide: ReviewService, useValue: {} },
      ],
    });
    fixture = TestBed.createComponent(ReviewCardComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('review', review);
    fixture.componentRef.setInput('unit', { unitCode: 'fit1045' } as IUnit);

    deleted = [];
    component.reviewDeleted.subscribe((id) => deleted.push(id));
    await settle();
  });

  describe('deleting', () => {
    it('asks first, then deletes once confirmed', async () => {
      await pickDelete();
      expect(deleted).toEqual([]);
      expect(popup()?.textContent).toContain('Are you sure?');

      popupButton('Delete')?.click();
      await settle();
      expect(deleted).toEqual(['r1']);
    });

    it('keeps the review when cancelled', async () => {
      await pickDelete();
      popupButton('Cancel')?.click();
      await settle();

      expect(deleted).toEqual([]);
      expect(popup()).toBeNull();
    });

    it('can be reached and cancelled from the keyboard', async () => {
      trigger().focus();
      expect(document.activeElement).toBe(trigger());

      await pickDelete();
      expect(document.activeElement?.textContent?.trim()).toBe('Cancel');

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await settle();
      expect(deleted).toEqual([]);
      expect(popup()).toBeNull();
      expect(document.activeElement).toBe(trigger());
    });
  });

  describe('with a keyboard or a screen reader', () => {
    const thumbs = (): NodeListOf<HTMLElement> =>
      fixture.nativeElement.querySelectorAll('.thumbs');
    const buttons = () =>
      Array.from(thumbs(), (thumb) =>
        [thumb.localName, thumb.ariaLabel, thumb.ariaPressed].join(' ')
      );

    it('likes with a button that says whether it is on', async () => {
      currentUser$.next({ ...author, _id: 'u2', likedReviews: ['r1'] });
      await settle();
      expect(buttons()).toEqual(['button Like true', 'button Dislike false']);

      const toggle = spyOn(component, 'toggleReaction');
      thumbs()[0].click();
      expect(toggle).toHaveBeenCalledOnceWith('like');
    });

    it('says to log in first when nobody is signed in', async () => {
      currentUser$.next(null);
      await settle();
      expect(buttons()).toEqual([
        'button Login to like false',
        'button Login to dislike false',
      ]);
    });

    it('links to the author by name', () => {
      const link: HTMLElement =
        fixture.nativeElement.querySelector('.user-section a');
      expect(link.getAttribute('href')).toBe('/user/abcd0001');
      expect(link.innerText).toContain('abcd0001');
      expect(link.querySelector('img')?.alt).toBe('');
      expect(link.tabIndex).toBe(0);
    });

    it('is not a stop for Tab on the moving wall beside the sign-in', async () => {
      component.variant = 'compact';
      await settle();
      const link: HTMLElement =
        fixture.nativeElement.querySelector('.user-section a');
      expect(link.tabIndex).toBe(-1);
    });
  });

  it('opens the form to edit it, and wants to be returned to', async () => {
    const navigate = spyOn(TestBed.inject(Router), 'navigate');
    await pickFromMenu('Edit');

    expect(navigate).toHaveBeenCalledOnceWith(
      ['/unit', 'fit1045', 'review', 'r1'],
      { state: { back: true } }
    );
  });

  it('takes the focus once when the form just saved it', async () => {
    const reviewService = TestBed.inject(ReviewService);
    const show = async () => {
      fixture = TestBed.createComponent(ReviewCardComponent);
      fixture.componentRef.setInput('review', review);
      fixture.componentRef.setInput('unit', { unitCode: 'fit1045' });
      await settle();
      return fixture.nativeElement.contains(document.activeElement);
    };
    reviewService.savedId = 'r2';
    expect(await show()).toBeFalse();
    reviewService.savedId = 'r1';
    expect(await show()).toBeTrue();
    expect(await show()).toBeFalse();
  });
});
