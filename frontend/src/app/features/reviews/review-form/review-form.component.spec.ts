import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { NotFoundComponent } from '@features/info/not-found/not-found.component';
import { GetUnitService } from '@features/units/get-unit.service';
import { IUser } from '@features/users/user.schema';
import { UserService } from '@features/users/user.service';
import { MessageService } from 'primeng/api';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { ReviewService } from '../review.service';
import { ReviewFormComponent } from './review-form.component';

@Component({ standalone: true, template: 'other page' })
class OtherPageComponent {}

const student = { _id: 'u1' };

const saved = {
  _id: 'r1',
  title: 'Good unit',
  description: 'Saved text',
  semester: 'Second semester',
  grade: 'D',
  year: 2009,
  overallRating: 3.5,
  contentRating: 4,
  facultyRating: 3,
  relevancyRating: 0,
  unit: { unitCode: 'fit1045' },
};

const fail = (status: number) =>
  throwError(() => new HttpErrorResponse({ status }));

describe('ReviewFormComponent', () => {
  let harness: RouterTestingHarness;
  let user$: BehaviorSubject<Pick<IUser, '_id'> | null>;
  let reviews: {
    getMyReviews: jasmine.Spy;
    createReview: jasmine.Spy;
    editReview: jasmine.Spy;
    savedId?: string;
  };
  let getUnit: jasmine.Spy;
  let addReview: jasmine.Spy;
  let validateSession: jasmine.Spy;
  let toasts: (string | undefined)[];
  let details: (string | undefined)[];

  const page = (): HTMLElement => harness.fixture.nativeElement;
  const path = () => TestBed.inject(Location).path();
  const find = <T extends HTMLElement>(selector: string) => {
    const element = page().querySelector<T>(selector);
    if (!element) throw new Error(`There is no ${selector}`);
    return element;
  };
  const field = (id: string) =>
    find<HTMLInputElement | HTMLTextAreaElement>(`#${id}`);

  const settle = async () => {
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();
  };

  const open = async (url: string, state?: object) => {
    await TestBed.inject(Router).navigateByUrl(url, { state });
    await settle();
  };

  const type = async (id: string, text: string) => {
    field(id).value = text;
    field(id).dispatchEvent(new Event('input'));
    await settle();
  };

  const pick = async (what: string, option: string) => {
    find(`app-dropdown[name="${what}"] button`).click();
    await settle();
    Array.from(page().querySelectorAll<HTMLElement>('[role="option"]'))
      .find((o) => o.textContent?.trim() === option)
      ?.click();
    await settle();
  };

  const submit = async () => {
    find('.submit').click();
    await settle();
  };

  const errors = () =>
    Array.from(page().querySelectorAll('.error'), (e) => e.textContent?.trim());

  const thisYear = new Date().getFullYear();

  const fillIn = async () => {
    await type('reviewTitle', 'Fun');
    await type('reviewDescription', 'Lots of labs');
    await pick('semester', 'First semester');
    await pick('year', String(thisYear));
    field('contentRating').value = '4.5';
    field('contentRating').dispatchEvent(new Event('input'));
    await settle();
  };

  const clearDrafts = () =>
    Object.keys(localStorage)
      .filter((key) => key.startsWith('reviewDraft:'))
      .forEach((key) => localStorage.removeItem(key));

  beforeEach(async () => {
    clearDrafts();
    user$ = new BehaviorSubject<Pick<IUser, '_id'> | null>(student);
    reviews = {
      getMyReviews: jasmine.createSpy().and.returnValue(of([])),
      createReview: jasmine.createSpy().and.returnValue(of({ _id: 'new' })),
      editReview: jasmine.createSpy().and.returnValue(of({})),
    };
    getUnit = jasmine
      .createSpy()
      .and.callFake((unitCode: string) => of({ unitCode }));
    addReview = jasmine.createSpy();
    validateSession = jasmine.createSpy().and.returnValue(of(null));
    toasts = [];
    details = [];

    TestBed.configureTestingModule({
      imports: [NoopAnimationsModule],
      providers: [
        provideRouter([
          { path: 'unit/:unitcode/review', component: ReviewFormComponent },
          {
            path: 'unit/:unitcode/review/:reviewId',
            component: ReviewFormComponent,
          },
          { path: 'not-found', component: NotFoundComponent },
          { path: '**', component: OtherPageComponent },
        ]),
        {
          provide: UserService,
          useValue: { currentUser$: user$, addReview, validateSession },
        },
        { provide: ReviewService, useValue: reviews },
        { provide: GetUnitService, useValue: { getByUnitcode: getUnit } },
        MessageService,
      ],
    });
    TestBed.inject(MessageService).messageObserver.subscribe((message) => {
      const { summary, detail } = [message].flat()[0];
      toasts.push(summary);
      details.push(detail);
    });
    harness = await RouterTestingHarness.create('/start');
  });

  afterEach(clearDrafts);

  describe('opening', () => {
    it('sends a visitor to sign in, and says where to come back to', async () => {
      user$.next(null);
      await open('/unit/fit1045/review', { back: true });

      expect(path()).toBe('/auth');
      expect(TestBed.inject(Location).getState()).toEqual(
        jasmine.objectContaining({
          returnTo: '/unit/fit1045/review',
          back: true,
        })
      );
      TestBed.inject(Location).back();
      await settle();
      expect(path()).toBe('/start');
    });

    it('sends a visitor to sign in when the session check fails', async () => {
      user$.next(null);
      validateSession.and.returnValue(fail(0));
      await open('/unit/fit1045/review');
      expect(path()).toBe('/auth');
    });

    it('waits for a session check that has not finished', async () => {
      user$.next(null);
      validateSession.and.returnValue(new Subject());
      await open('/unit/fit1045/review');
      expect(path()).toBe('/unit/fit1045/review');
      expect(page().querySelector('p-skeleton')).not.toBeNull();

      user$.next(student);
      await settle();
      expect(field('reviewTitle').value).toBe('');
    });

    it('starts empty, with the focus on the heading', async () => {
      await open('/unit/FIT1045/review');

      expect(document.activeElement?.textContent).toBe('Review for FIT1045');
      expect(field('reviewTitle').value).toBe('');
      expect(field('reviewDescription').value).toBe('');
      expect(page().textContent).toContain('Select a semester');
      expect(page().textContent).toContain('Select a year');
      expect(page().textContent).toContain('Rather not say');
      expect(find('.submit').textContent).toContain('Post');
    });

    it('shows the 404 page for a unit that does not exist', async () => {
      getUnit.and.returnValue(fail(404));
      await open('/unit/xxx9999/review');

      expect(page().textContent).toContain('404 Not Found');
      expect(path()).toBe('/unit/xxx9999/review');
    });

    it('says so when it cannot load', async () => {
      reviews.getMyReviews.and.returnValue(fail(500));
      await open('/unit/fit1045/review');

      expect(page().textContent).toContain('could not be loaded');
    });

    it('opens your review when you already have one for the unit', async () => {
      reviews.getMyReviews.and.returnValue(of([saved]));
      await open('/unit/fit1045/review', { back: true });
      await settle();

      expect(path()).toBe('/unit/fit1045/review/r1');
      expect(TestBed.inject(Location).getState()).toEqual(
        jasmine.objectContaining({ back: true })
      );
      TestBed.inject(Location).back();
      await settle();
      expect(path()).toBe('/start');
    });

    it('fills every field with the review to edit', async () => {
      reviews.getMyReviews.and.returnValue(of([saved]));
      await open('/unit/fit1045/review/r1');

      expect(field('reviewTitle').value).toBe('Good unit');
      expect(field('reviewDescription').value).toBe('Saved text');
      expect(page().textContent).toContain('Second semester');
      expect(page().textContent).toContain('2009');
      expect(find('app-dropdown[name="grade"]').textContent?.trim()).toBe('D');
      expect(field('contentRating').value).toBe('4');
      expect(field('facultyRating').value).toBe('3');
      expect(field('relevancyRating').value).toBe('0');
      expect(find('.submit').textContent).toContain('Edit');
    });

    for (const [what, url] of [
      ["someone else's review or none", '/unit/fit1045/review/r2'],
      ['your review of another unit', '/unit/fit2004/review/r1'],
    ])
      it(`shows the 404 page for ${what}`, async () => {
        reviews.getMyReviews.and.returnValue(of([saved]));
        await open(url);

        expect(page().textContent).toContain('404 Not Found');
      });

    it('starts over when the address changes to the form of another unit', async () => {
      await open('/unit/fit2004/review');
      const reload = jasmine.createSpy();
      Object.assign(harness.routeDebugElement?.componentInstance, {
        document: { location: { reload } },
      });

      await open('/unit/fit1045/review');
      expect(reload).toHaveBeenCalledTimes(1);
    });

    it('stays out of search results, and only while it is open', async () => {
      const robots = () =>
        document.querySelector('meta[name="robots"]')?.getAttribute('content');
      await open('/unit/fit1045/review');
      expect(robots()).toBe('noindex');

      await open('/start');
      expect(robots()).not.toBe('noindex');
    });
  });

  describe('checking the answers', () => {
    it('shows what is missing beside each field, and goes to the first', async () => {
      await open('/unit/fit1045/review');
      expect(errors()).toEqual(['', '', '', '']);
      await type('reviewTitle', '  ');
      await submit();

      expect(errors()).toEqual([
        'Add a title',
        'Add a description',
        'Pick a semester',
        'Pick a year',
      ]);
      expect(document.activeElement).toBe(field('reviewTitle'));
      expect(field('reviewTitle').getAttribute('aria-invalid')).toBe('true');
      expect(reviews.createReview).not.toHaveBeenCalled();

      await fillIn();
      expect(errors()).toEqual(['', '', '', '']);
    });

    it('refuses special characters as soon as they are there', async () => {
      await open('/unit/fit1045/review');
      await type('reviewDescription', 'a/b <c>');
      expect(errors()[1]).toBe('Remove / > <');
    });

    it('counts near the limit, and refuses more without cutting it', async () => {
      await open('/unit/fit1045/review');
      const count = () => page().querySelector('.count')?.textContent;
      await type('reviewTitle', 'a'.repeat(107));
      expect(count()).toBeUndefined();
      await type('reviewTitle', 'a'.repeat(120));
      expect(count()).toBe('120 / 120');
      expect(errors()[0]).toBe('');

      await type('reviewTitle', 'a'.repeat(121));
      expect(count()).toBe('121 / 120');
      expect(errors()[0]).toBe('Too long');
      expect(field('reviewTitle').value.length).toBe(121);
    });

    it('lets an old review keep its long text and characters', async () => {
      const old = { ...saved, description: 'a/b'.repeat(2000) };
      reviews.getMyReviews.and.returnValue(of([old]));
      await open('/unit/fit1045/review/r1');
      await type('reviewTitle', 'New title');
      await submit();

      expect(reviews.editReview).toHaveBeenCalledTimes(1);
    });
  });

  describe('saving', () => {
    it('posts the answers once and returns to the unit page', async () => {
      const answer = new Subject<{ _id: string }>();
      reviews.createReview.and.returnValue(answer);
      await open('/unit/fit1045/review');
      await fillIn();
      await submit();
      await submit();

      expect(reviews.createReview).toHaveBeenCalledOnceWith(
        'fit1045',
        jasmine.objectContaining({
          author: 'u1',
          title: 'Fun',
          description: 'Lots of labs',
          semester: 'First semester',
          year: thisYear,
          grade: undefined,
          contentRating: 4.5,
          facultyRating: 0,
          relevancyRating: 0,
          overallRating: 4.5,
        })
      );
      expect(path()).toBe('/unit/fit1045/review');
      expect(field('reviewTitle').closest('[inert]')).not.toBeNull();

      answer.next({ _id: 'new' });
      await settle();
      expect(path()).toBe('/unit/fit1045');
      expect(toasts).toEqual(['Review submitted!']);
      expect(addReview).toHaveBeenCalledOnceWith('new');
      expect(reviews.savedId).toBe('new');
      expect(localStorage.getItem('reviewDraft:u1:fit1045')).toBeNull();
    });

    it('posts a grade only when there is one', async () => {
      await open('/unit/fit1045/review');
      await fillIn();
      await pick('grade', 'HD');
      await submit();

      expect(reviews.createReview).toHaveBeenCalledOnceWith(
        'fit1045',
        jasmine.objectContaining({ grade: 'HD' })
      );
    });

    it('can change the grade, or take it away', async () => {
      reviews.getMyReviews.and.returnValue(of([saved]));
      for (const [option, grade] of [
        ['C', 'C'],
        ['Rather not say', null],
      ] as const) {
        await open('/unit/fit1045/review/r1');
        await pick('grade', option);
        await submit();
        expect(reviews.editReview.calls.mostRecent().args[0].grade).toBe(grade);
        await open('/list');
      }
    });

    it('returns to the profile when an edit began there', async () => {
      reviews.getMyReviews.and.returnValue(of([saved]));
      await open('/user/abcd0001');
      await open('/unit/fit1045/review/r1', { back: true });
      await type('reviewTitle', 'Better title');
      await submit();
      await settle();

      expect(reviews.editReview).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({
          _id: 'r1',
          title: 'Better title',
          semester: 'Second semester',
          year: 2009,
          grade: undefined,
          overallRating: 3.5,
        })
      );
      expect(path()).toBe('/user/abcd0001');
      expect(toasts).toEqual(['Review updated!']);
      expect(addReview).not.toHaveBeenCalled();
    });

    it('keeps the text and can try again when saving fails', async () => {
      reviews.createReview.and.returnValue(fail(500));
      await open('/unit/fit1045/review');
      await fillIn();
      await submit();

      expect(toasts).toEqual(['Review not posted']);
      expect(page().querySelector('[inert]')).toBeNull();
      expect(field('reviewDescription').value).toBe('Lots of labs');
      expect(localStorage.getItem('reviewDraft:u1:fit1045')).toContain('labs');

      const cleared = jasmine.createSpy();
      TestBed.inject(MessageService).clearObserver.subscribe(cleared);
      reviews.createReview.and.returnValue(of({ _id: 'new' }));
      await submit();
      expect(cleared).toHaveBeenCalledTimes(1);
      expect(reviews.createReview).toHaveBeenCalledTimes(2);
    });

    it('says that there is a review already, posted elsewhere', async () => {
      reviews.createReview.and.returnValue(fail(409));
      await open('/unit/fit1045/review');
      await fillIn();
      await submit();

      expect(details).toEqual(['You have already reviewed this unit']);
    });

    it('finishes after the student leaves, and stays where they went', async () => {
      const answer = new Subject<{ _id: string }>();
      reviews.createReview.and.returnValue(answer);
      await open('/unit/fit1045/review');
      await fillIn();
      await submit();
      await open('/list');
      answer.next({ _id: 'new' });
      await settle();

      expect(path()).toBe('/list');
      expect(toasts).toEqual(['Review submitted!']);
      expect(localStorage.getItem('reviewDraft:u1:fit1045')).toBeNull();
    });
  });

  describe('leaving without saving', () => {
    const draft = () => page().querySelector('.draft');

    it('brings the text back, until it is discarded', async () => {
      await open('/unit/fit1045/review');
      expect(draft()).toBeNull();
      await type('reviewDescription', 'Half a review');
      await open('/start');
      await open('/unit/fit1045/review');

      expect(draft()).not.toBeNull();
      expect(field('reviewDescription').value).toBe('Half a review');

      find('.draft button').click();
      await settle();
      expect(field('reviewDescription').value).toBe('');
      expect(draft()).toBeNull();
      expect(document.activeElement?.tagName).toBe('H1');
      expect(localStorage.getItem('reviewDraft:u1:fit1045')).toBeNull();
    });

    it('brings back every answer', async () => {
      await open('/unit/fit1045/review');
      await fillIn();
      for (const [id, rating] of [
        ['facultyRating', '2'],
        ['relevancyRating', '1.5'],
      ]) {
        field(id).value = rating;
        field(id).dispatchEvent(new Event('input'));
      }
      await settle();
      await open('/start');
      await open('/unit/fit1045/review');
      await submit();

      expect(reviews.createReview).toHaveBeenCalledOnceWith(
        'fit1045',
        jasmine.objectContaining({
          title: 'Fun',
          description: 'Lots of labs',
          semester: 'First semester',
          year: thisYear,
          contentRating: 4.5,
          facultyRating: 2,
          relevancyRating: 1.5,
        })
      );
    });

    it('does not undo what was saved on another device since', async () => {
      reviews.getMyReviews.and.returnValue(of([saved]));
      await open('/unit/fit1045/review/r1');
      await type('reviewTitle', 'Better title');
      await open('/start');
      reviews.getMyReviews.and.returnValue(
        of([{ ...saved, description: 'Newer text', year: 2010 }])
      );
      await open('/unit/fit1045/review/r1');

      expect(field('reviewTitle').value).toBe('Better title');
      expect(field('reviewDescription').value).toBe('Newer text');
      expect(page().textContent).toContain('2010');
    });

    it('ignores a draft that someone changed by hand', async () => {
      localStorage.setItem(
        'reviewDraft:u1:fit1045',
        '{"title":null,"year":2024,"description":"Mine"}'
      );
      await open('/unit/fit1045/review');

      expect(field('reviewTitle').value).toBe('');
      expect(field('reviewDescription').value).toBe('Mine');
    });

    it('keeps it through a session that ends', async () => {
      await open('/unit/fit1045/review');
      await type('reviewDescription', 'Half a review');
      user$.next(null);
      await settle();
      expect(path()).toBe('/auth');

      user$.next(student);
      await open('/unit/fit1045/review');
      expect(field('reviewDescription').value).toBe('Half a review');
    });

    it('never shows it to another account or on another unit', async () => {
      await open('/unit/fit1045/review');
      await type('reviewDescription', 'Half a review');
      await open('/start');
      await open('/unit/fit2004/review');
      expect(draft()).toBeNull();

      user$.next({ _id: 'u2' });
      await open('/start');
      await open('/unit/fit1045/review');
      expect(draft()).toBeNull();
    });
  });
});
