import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { IUnit } from '@features/units/unit.schema';
import { IUser } from '@features/users/user.schema';
import { UserService } from '@features/users/user.service';
import { BehaviorSubject } from 'rxjs';
import { IReviewAuthorPopulated, IUpdateReview } from '../review.schema';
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
  let edited: IUpdateReview[];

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

  const pickDelete = async () => {
    trigger().click();
    await settle();
    Array.from(document.querySelectorAll<HTMLElement>('.p-menuitem-link'))
      .find((link) => link.textContent?.trim() === 'Delete')!
      .click();
    await settle();
  };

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
    edited = [];
    component.reviewDeleted.subscribe((id) => deleted.push(id));
    component.reviewEdited.subscribe((edit) => edited.push(edit));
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

  describe('editing', () => {
    const write = (description: string) => {
      component.startEditReview(component.review!);
      fixture.detectChanges();
      component.writeReviewDialog.review!.description = description;
    };

    afterEach(async () => {
      TestBed.resetTestingModule();
      await new Promise((resolve) => setTimeout(resolve));
      document.querySelectorAll('.p-dialog-mask').forEach((el) => el.remove());
    });

    it('reopens with the submitted text until the review is saved', () => {
      write('New text');
      component.writeReviewDialog.submitReview();
      expect(edited.length).toBe(1);

      component.startEditReview(component.review!);
      expect(component.reviewEdit.description).toBe('New text');
    });

    it('starts from the saved review again after a save', () => {
      write('New text');
      component.writeReviewDialog.submitReview();
      fixture.componentRef.setInput('review', {
        ...review,
        description: 'Text from the server',
        updatedAt: '2026-01-02T00:00:00.000Z',
      });

      component.startEditReview(component.review!);
      expect(component.reviewEdit.description).toBe('Text from the server');
    });

    it('drops changes typed after a failed edit but never submitted', () => {
      write('New text');
      component.writeReviewDialog.submitReview();
      write('Abandoned text');
      component.writeReviewDialog.closeDialog();

      component.startEditReview(component.review!);
      expect(component.reviewEdit.description).toBe('New text');
    });

    it('drops changes that were never submitted', () => {
      write('Abandoned text');
      component.writeReviewDialog.closeDialog();

      component.startEditReview(component.review!);
      expect(component.reviewEdit.description).toBe('Saved text');
    });
  });
});
