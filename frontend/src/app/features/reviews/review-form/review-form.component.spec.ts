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
import { Answers } from './review-form.types';

@Component({ standalone: true, template: 'other page' })
class OtherPageComponent {}

const student = { _id: 'u1' };

const saved = {
  _id: 'r1',
  title: 'Good unit',
  description: 'Saved text',
  semester: 'Second semester',
  year: 2009,
  overallRating: 3.5,
  contentRating: 4,
  facultyRating: 3,
  relevancyRating: 0,
  unit: { unitCode: 'fit1045' },
};

const thisYear = new Date().getFullYear();

const DRAFT_KEY = 'reviewDraft:u1:fit1045';

const fail = (status: number) =>
  throwError(() => new HttpErrorResponse({ status }));

describe('ReviewFormComponent', () => {
  let harness: RouterTestingHarness;
  let user$: BehaviorSubject<Pick<IUser, '_id'> | null>;
  let reviews: {
    getReviewsByUser: jasmine.Spy;
    createReview: jasmine.Spy;
    editReview: jasmine.Spy;
    savedId?: string;
  };
  let getUnit: jasmine.Spy;
  let addReview: jasmine.Spy;
  let setQuickRating: jasmine.Spy;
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
  const text = (selector: string) =>
    find(selector).textContent?.replace(/\s+/g, ' ').trim();
  const question = () => text('.open h1');
  const error = () => text('.open .error');
  const textBox = () =>
    find<HTMLInputElement | HTMLTextAreaElement>('.open .text');
  const discard = () => page().querySelector('.discard');

  const settle = async () => {
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();
  };

  const open = async (url: string, state?: object) => {
    await TestBed.inject(Router).navigateByUrl(url, { state });
    await settle();
  };

  const openDraft = (draft: Partial<Answers>) => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    return open('/unit/fit1045/review');
  };

  const press = async (selector: string) => {
    find(selector).click();
    await settle();
  };
  const next = () => press('.open .next');

  const pick = async (option: string) => {
    Array.from(
      page().querySelectorAll<HTMLElement>('.open label, [role="option"]')
    )
      .find((choice) => choice.textContent?.trim() === option)
      ?.click();
    await settle();
  };

  const type = async (answer: string) => {
    textBox().value = answer;
    textBox().dispatchEvent(new Event('input'));
    await settle();
  };

  const rate = async (rating: number) => {
    const range = find<HTMLInputElement>('.open [type="range"]');
    range.value = String(rating);
    range.dispatchEvent(new Event('input'));
    await settle();
  };

  const steps = [
    {
      asks: 'What semester did you take this unit?',
      missing: 'Pick a semester',
      answer: () => pick('First semester'),
    },
    {
      asks: 'What year did you take this unit?',
      missing: 'Pick a year',
      answer: () => pick(String(thisYear)),
    },
    {
      asks: 'How much did you enjoy this unit?',
      missing: 'Pick a rating',
      answer: () => rate(4.5),
    },
    {
      asks: 'How manageable was the unit content?',
      missing: 'Pick a rating',
      answer: () => rate(2),
    },
    {
      asks: 'How useful was it for your future career or studies?',
      missing: 'Pick a rating',
      answer: () => rate(1.5),
    },
    {
      asks: 'Describe your experience with this unit',
      missing: 'Add a description',
      answer: () => type('Lots of labs'),
    },
    {
      asks: 'Give your review a title',
      missing: 'Add a title',
      answer: () => type('Fun'),
    },
  ];

  const fillIn = async () => {
    for (const { answer } of steps) {
      await answer();
      await next();
    }
  };

  const clearDrafts = () =>
    Object.keys(localStorage)
      .filter((key) => key.startsWith('reviewDraft:'))
      .forEach((key) => localStorage.removeItem(key));

  beforeEach(async () => {
    clearDrafts();
    user$ = new BehaviorSubject<Pick<IUser, '_id'> | null>(student);
    reviews = {
      getReviewsByUser: jasmine.createSpy().and.returnValue(of([])),
      createReview: jasmine.createSpy().and.returnValue(of({ _id: 'new' })),
      editReview: jasmine.createSpy().and.returnValue(of({})),
    };
    getUnit = jasmine
      .createSpy()
      .and.callFake((unitCode: string) => of({ unitCode }));
    addReview = jasmine.createSpy();
    setQuickRating = jasmine.createSpy();
    validateSession = jasmine.createSpy().and.returnValue(of(null));
    toasts = [];
    details = [];

    TestBed.configureTestingModule({
      imports: [NoopAnimationsModule],
      providers: [
        provideRouter([
          {
            path: 'unit/:unitcode/review',
            children: [
              { path: '', component: ReviewFormComponent },
              { path: ':reviewId', component: ReviewFormComponent },
            ],
          },
          { path: 'not-found', component: NotFoundComponent },
          { path: '**', component: OtherPageComponent },
        ]),
        {
          provide: UserService,
          useValue: {
            currentUser$: user$,
            addReview,
            setQuickRating,
            validateSession,
          },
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
    harness.fixture.autoDetectChanges();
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
      expect(find('.notice [aria-label="Loading"]')).toBeDefined();

      user$.next(student);
      await settle();
      expect(question()).toBe(steps[0].asks);
      expect(page().querySelector('.notice')).toBeNull();
    });

    it('starts at the first question, with nothing picked', async () => {
      await open('/unit/FIT1045/review');

      expect(document.activeElement).toBe(find('.open h1'));
      expect(question()).toBe(steps[0].asks);
      expect(page().querySelector(':checked')).toBeNull();
      expect(text('.open .top')).toBe('Back to FIT1045 1 of 8 Save and exit');
    });

    it('shows the 404 page for a unit that does not exist', async () => {
      getUnit.and.returnValue(fail(404));
      await open('/unit/xxx9999/review');

      expect(page().textContent).toContain('404 Not Found');
      expect(path()).toBe('/unit/xxx9999/review');
    });

    it('says so when it cannot load', async () => {
      reviews.getReviewsByUser.and.returnValue(fail(500));
      await open('/unit/fit1045/review');

      expect(text('.notice')).toContain('could not be loaded');
    });

    it('opens your review when you already have one for the unit', async () => {
      reviews.getReviewsByUser.and.returnValue(of([saved]));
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

    it('shows every answer of the review to edit', async () => {
      reviews.getReviewsByUser.and.returnValue(of([saved]));
      await open('/unit/fit1045/review/r1');

      expect(question()).toBe('Edit your review');
      expect(
        Array.from(page().querySelectorAll('.answer'), (answer) =>
          answer.textContent?.trim()
        )
      ).toEqual([
        'Second semester',
        '2009',
        '4',
        '3',
        'Not rated',
        'Saved text',
        'Good unit',
      ]);
      expect(text('.open .next')).toBe('Save changes');
    });

    for (const [what, url] of [
      ["someone else's review or none", '/unit/fit1045/review/r2'],
      ['your review of another unit', '/unit/fit2004/review/r1'],
    ])
      it(`shows the 404 page for ${what}`, async () => {
        reviews.getReviewsByUser.and.returnValue(of([saved]));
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

  describe('answering', () => {
    it('asks one question at a time, and waits for each answer', async () => {
      await open('/unit/fit1045/review');
      for (const { asks, missing, answer } of steps) {
        expect(question()).toBe(asks);
        expect(error()).toBe('');

        await next();
        expect(question()).toBe(asks);
        expect(error()).toBe(missing);
        expect(document.activeElement).toBe(
          find('.open input, .open textarea')
        );

        await answer();
        expect(error()).toBe('');
        await next();
      }

      expect(question()).toBe('Check your review');
      expect(document.activeElement).toBe(find('.open h1'));
      expect(reviews.createReview).not.toHaveBeenCalled();
    });

    it('puts the cursor in the text box, unless that opens a keyboard', async () => {
      const [mouse, touch] = [matchMedia('all'), matchMedia('not all')];
      const pointer = spyOn(window, 'matchMedia').and.returnValue(mouse);
      await openDraft({ description: 'Half a review' });
      expect(document.activeElement).toBe(textBox());

      pointer.and.returnValue(touch);
      await open('/start');
      await open('/unit/fit1045/review');
      expect(document.activeElement).toBe(find('.open h1'));
    });

    it('takes the less common semesters from a list', async () => {
      await open('/unit/fit1045/review');
      await press('app-dropdown button');
      await pick('Term 2');
      expect(text('.semester .answer')).toBe('Term 2');
      expect(text('app-dropdown')).toBe('Term 2');
      expect(page().querySelector(':checked')).toBeNull();

      await pick('Full year');
      expect(text('.semester .answer')).toBe('Full year');
      expect(text('app-dropdown')).toBe('Another one');
    });

    it('changes the picture with every star, a half one too', async () => {
      const stars = () =>
        find('.open .reaction').style.getPropertyValue('--stars');

      await openDraft({ contentRating: 4 });
      expect(stars()).toBe('4');

      await rate(4.5);
      expect(stars()).toBe('5');

      await next();
      expect(question()).toBe(steps[3].asks);
      expect(stars()).toBe('0');
    });

    it('refuses special characters as soon as they are there', async () => {
      await openDraft({ description: 'Half a review' });
      await type('a/b <c>');
      expect(error()).toBe('Remove / > <');

      await next();
      expect(question()).toBe('Describe your experience with this unit');
    });

    it('counts near the limit, and refuses more without cutting it', async () => {
      await openDraft({ title: 'Fun' });
      await type('a'.repeat(107));
      expect(page().querySelector('.open .actions p')).toBeNull();
      await type('a'.repeat(120));
      expect(text('.open .actions p')).toBe('120 of 120 characters');
      expect(error()).toBe('');

      await type('a'.repeat(121));
      expect(text('.open .actions p')).toBe('121 of 120 characters');
      expect(error()).toBe('Too long');
      expect(textBox().value.length).toBe(121);
    });

    it('lets an old review keep its long text and characters', async () => {
      const old = { ...saved, description: 'a/b'.repeat(2000) };
      reviews.getReviewsByUser.and.returnValue(of([old]));
      await open('/unit/fit1045/review/r1');
      await press('.title .change');
      await type('New title');
      await next();
      await next();

      expect(reviews.editReview).toHaveBeenCalledTimes(1);
    });

    it('returns to the last page after a change', async () => {
      await open('/unit/fit1045/review');
      await fillIn();
      await press('.year .change');
      expect(question()).toBe('What year did you take this unit?');

      await pick(String(thisYear - 1));
      await next();
      expect(question()).toBe('Check your review');
      expect(text('.year .answer')).toBe(String(thisYear - 1));
    });

    it('opens the question that still needs an answer instead of posting', async () => {
      await open('/unit/fit1045/review');
      await fillIn();
      await press('.description .change');
      await type('  ');
      await press('.open .top button');
      expect(question()).toBe(steps[4].asks);
      await next();
      await next();

      expect(question()).toBe('Describe your experience with this unit');
      expect(error()).toBe('Add a description');
      expect(reviews.createReview).not.toHaveBeenCalled();
    });

    it('cuts a long review on the last page, until you open it', async () => {
      await openDraft({ title: 'Fun', description: 'Lots of labs' });
      await next();
      expect(page().querySelector('.more')).toBeNull();

      await press('.description .change');
      await type('Lots of labs. '.repeat(200));
      await next();
      const cut = find('.words').clientHeight;
      expect(text('.more')).toBe('Show more');

      await press('.more');
      expect(find('.words').clientHeight).toBeGreaterThan(cut * 2);
      expect(text('.more')).toBe('Show less');
    });
  });

  describe('saving', () => {
    it('posts the answers once and returns to the unit page', async () => {
      const answer = new Subject<{ _id: string }>();
      reviews.createReview.and.returnValue(answer);
      await open('/unit/fit1045/review');
      await fillIn();
      await next();
      await next();

      expect(reviews.createReview).toHaveBeenCalledOnceWith('fit1045', {
        _id: '',
        author: 'u1',
        title: 'Fun',
        description: 'Lots of labs',
        semester: 'First semester',
        year: thisYear,
        contentRating: 4.5,
        facultyRating: 2,
        relevancyRating: 1.5,
        overallRating: 2.7,
      });
      expect(path()).toBe('/unit/fit1045/review');
      await press('.title .change');
      expect(question()).toBe('Check your review');

      answer.next({ _id: 'new' });
      await settle();
      expect(path()).toBe('/unit/fit1045');
      expect(toasts).toEqual(['Review submitted!']);
      expect(addReview).toHaveBeenCalledOnceWith('new');
      expect(setQuickRating).toHaveBeenCalledOnceWith('fit1045', 0);
      expect(reviews.savedId).toBe('new');
      expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    });

    it('returns to the profile when an edit began there', async () => {
      reviews.getReviewsByUser.and.returnValue(of([saved]));
      await open('/user/abcd0001');
      await open('/unit/fit1045/review/r1', { back: true });
      await press('.title .change');
      await type('Better title');
      await next();
      await next();
      await settle();

      expect(reviews.editReview).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({
          _id: 'r1',
          title: 'Better title',
          semester: 'Second semester',
          year: 2009,
          overallRating: 3.5,
        })
      );
      expect(path()).toBe('/user/abcd0001');
      expect(toasts).toEqual(['Review updated!']);
      expect(addReview).not.toHaveBeenCalled();
      expect(setQuickRating).not.toHaveBeenCalled();
    });

    it('keeps the answers and can try again when saving fails', async () => {
      reviews.createReview.and.returnValue(fail(500));
      await open('/unit/fit1045/review');
      await fillIn();
      await next();

      expect(toasts).toEqual(['Review not posted']);
      expect(question()).toBe('Check your review');
      expect(text('.description .answer')).toBe('Lots of labs');
      expect(localStorage.getItem(DRAFT_KEY)).toContain('labs');

      const cleared = jasmine.createSpy();
      TestBed.inject(MessageService).clearObserver.subscribe(cleared);
      reviews.createReview.and.returnValue(of({ _id: 'new' }));
      await next();
      expect(cleared).toHaveBeenCalledTimes(1);
      expect(reviews.createReview).toHaveBeenCalledTimes(2);
    });

    it('says that there is a review already, posted elsewhere', async () => {
      reviews.createReview.and.returnValue(fail(409));
      await open('/unit/fit1045/review');
      await fillIn();
      await next();

      expect(details).toEqual(['You have already reviewed this unit']);
    });

    it('finishes after the student leaves, and stays where they went', async () => {
      const answer = new Subject<{ _id: string }>();
      reviews.createReview.and.returnValue(answer);
      await open('/unit/fit1045/review');
      await fillIn();
      await next();
      await open('/list');
      answer.next({ _id: 'new' });
      await settle();

      expect(path()).toBe('/list');
      expect(toasts).toEqual(['Review submitted!']);
      expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    });
  });

  describe('leaving without saving', () => {
    it('comes back to the same question, until the draft is discarded', async () => {
      await open('/unit/fit1045/review');
      expect(discard()).toBeNull();
      await pick('Full year');
      await next();
      await pick(String(thisYear));
      await open('/start');
      await open('/unit/fit1045/review');

      expect(question()).toBe('What year did you take this unit?');
      expect(text('.semester .answer')).toBe('Full year');
      expect(page().querySelectorAll(':checked').length).toBe(2);

      await press('.open .discard');
      expect(question()).toBe(steps[0].asks);
      expect(page().querySelector(':checked')).toBeNull();
      expect(discard()).toBeNull();
      expect(document.activeElement).toBe(find('.open h1'));
      expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    });

    it('brings back every answer', async () => {
      await open('/unit/fit1045/review');
      await fillIn();
      await open('/start');
      await open('/unit/fit1045/review');
      expect(question()).toBe('Give your review a title');
      await next();
      await next();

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
      reviews.getReviewsByUser.and.returnValue(of([saved]));
      await open('/unit/fit1045/review/r1');
      await press('.title .change');
      await type('Better title');
      await open('/start');
      reviews.getReviewsByUser.and.returnValue(
        of([{ ...saved, description: 'Newer text', year: 2010 }])
      );
      await open('/unit/fit1045/review/r1');

      expect(text('.title .answer')).toBe('Better title');
      expect(text('.description .answer')).toBe('Newer text');
      expect(text('.year .answer')).toBe('2010');
    });

    it('ignores a draft that someone changed by hand', async () => {
      localStorage.setItem(
        DRAFT_KEY,
        '{"title":null,"year":2024,"description":"Mine"}'
      );
      await open('/unit/fit1045/review');

      expect(text('.title .answer')).toBe('');
      expect(text('.year .answer')).toBe('');
      expect(textBox().value).toBe('Mine');
    });

    it('keeps it through a session that ends', async () => {
      await open('/unit/fit1045/review');
      await pick('Full year');
      user$.next(null);
      await settle();
      expect(path()).toBe('/auth');

      user$.next(student);
      await open('/unit/fit1045/review');
      expect(text('.semester .answer')).toBe('Full year');
    });

    it('never shows it to another account or on another unit', async () => {
      await openDraft({ description: 'Half a review' });
      expect(discard()).not.toBeNull();
      await open('/start');
      await open('/unit/fit2004/review');
      expect(discard()).toBeNull();

      user$.next({ _id: 'u2' });
      await open('/start');
      await open('/unit/fit1045/review');
      expect(discard()).toBeNull();
    });

    it('says that a draft is saved, if there is one', async () => {
      await open('/unit/fit1045/review');
      await press('.open .exit');
      expect(path()).toBe('/unit/fit1045');
      expect(toasts).toEqual([]);

      await open('/unit/fit1045/review');
      await pick('Full year');
      await press('.open .exit');
      expect(toasts).toEqual(['Draft saved']);
    });
  });
});
