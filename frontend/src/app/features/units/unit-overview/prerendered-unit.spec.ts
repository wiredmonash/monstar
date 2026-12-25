import { makeStateKey, TransferState } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { NotFoundComponent } from '@features/info/not-found/not-found.component';
import { ReviewService } from '@features/reviews/review.service';
import { UserService } from '@features/users/user.service';
import { of, Subject } from 'rxjs';
import { GetUnitService } from '../get-unit.service';
import { holdReview, unitMayExist } from './prerendered-unit';
import { UnitOverviewComponent } from './unit-overview.component';

describe('UnitOverviewComponent on a page the server rendered', () => {
  const unit = (name: string, author?: object) => ({
    unitCode: 'fit1045',
    name,
    avgOverallRating: 4,
    avgRelevancyRating: 4,
    avgFacultyRating: 4,
    avgContentRating: 4,
    reviews: [
      {
        _id: 'r1',
        title: 'Great',
        description: 'Loved it',
        createdAt: '2026-03-02T10:00:00.000Z',
        likes: 0,
        dislikes: 0,
        author,
      },
    ],
  });

  const open = async (
    prerendered: object | null,
    answer: Subject<object>,
    path = '/unit/FIT1045',
    user: object | null = null
  ) => {
    TestBed.configureTestingModule({
      imports: [NoopAnimationsModule],
      providers: [
        provideRouter([
          {
            path: 'unit/:unitcode',
            component: UnitOverviewComponent,
            canMatch: [unitMayExist],
          },
          { path: '**', component: NotFoundComponent },
        ]),
        {
          provide: GetUnitService,
          useValue: { getByUnitcode: () => answer, hasMapData: () => of(true) },
        },
        { provide: ReviewService, useValue: {} },
        {
          provide: UserService,
          useValue: { currentUser$: of(user), currentUserValue: user },
        },
      ],
    });
    TestBed.inject(TransferState).set(
      makeStateKey<object | null>('unit'),
      prerendered
    );

    const harness = await RouterTestingHarness.create(path);
    harness.detectChanges();
    return harness;
  };

  const text = (harness: RouterTestingHarness) =>
    (harness.fixture.nativeElement as HTMLElement).textContent;

  it('shows the unit before the API answers, without calling reviewers Anonymous', async () => {
    const harness = await open(unit('From HTML'), new Subject());

    expect(text(harness)).toContain('From HTML');
    expect(text(harness)).toContain('Loved it');
    expect(text(harness)).not.toContain('Anonymous');
    expect(
      harness.fixture.nativeElement.querySelector('p-skeleton')
    ).toBeNull();
  });

  it('takes the numbers and authors from the API when it answers', async () => {
    const answer = new Subject<object>();
    const harness = await open(unit('From HTML'), answer);
    answer.next(unit('From API', { _id: 'u1', username: 'abcd0001' }));
    harness.detectChanges();

    expect(text(harness)).toContain('From API');
    expect(text(harness)).toContain('abcd0001');
  });

  it('does not count reviews it cannot show, whose author is gone', async () => {
    const answer = new Subject<object>();
    const harness = await open(unit('From HTML'), answer);
    const fresh = unit('From API', { _id: 'u1', username: 'abcd0001' });
    const [review] = fresh.reviews;
    const orphan = { ...review, _id: 'r2', author: null as never };
    answer.next({ ...fresh, reviews: [review, orphan] });
    harness.detectChanges();

    const page = harness.fixture.nativeElement as HTMLElement;
    expect(page.querySelectorAll('.review-card').length).toBe(1);
    expect(page.querySelector('.review-count')!.textContent).toContain(
      '1 review'
    );
  });

  it('keeps a review in its own card when the API has a new one above it', async () => {
    const answer = new Subject<object>();
    const harness = await open(unit('From HTML'), answer);
    const page = harness.fixture.nativeElement as HTMLElement;
    const card = page.querySelector('app-review-card');

    const fresh = unit('From API', { _id: 'u1', username: 'abcd0001' });
    const [review] = fresh.reviews;
    fresh.reviews = [review, { ...review, _id: 'r2', title: 'New', likes: 5 }];
    answer.next(fresh);
    harness.detectChanges();

    const cards = page.querySelectorAll('app-review-card');
    expect(cards[0].textContent).toContain('New');
    expect(cards[1]).toBe(card!);
  });

  it('holds the review being read, but not the visitor who scrolls on', async () => {
    const root = document.documentElement;
    root.style.scrollBehavior = 'smooth'; // As on the site
    const answer = new Subject<object>();
    const long = unit('From HTML');
    const [review] = long.reviews;
    long.reviews = Array.from({ length: 30 }, (_, i) => ({
      ...review,
      _id: `r${i}`,
    }));
    const harness = await open(long, answer);
    const cards = () =>
      Array.from<HTMLElement>(
        harness.fixture.nativeElement.querySelectorAll('.review-card')
      );
    const read = cards()[15];
    const top = () => read.getBoundingClientRect().top;
    read.scrollIntoView({ block: 'center', behavior: 'instant' });
    const before = top();

    const added = { ...review, _id: 'new', title: 'New', likes: 5 };
    const author = { _id: 'u1', username: 'abcd0001' };
    const reviews = [...long.reviews, added].map((r) => ({ ...r, author }));
    answer.next({ ...long, reviews });
    // The browser can scroll between the answer and the next render
    read.scrollIntoView({ block: 'start', behavior: 'instant' });
    const scrolled = top();
    harness.detectChanges();
    root.style.scrollBehavior = '';

    expect(cards()[0].textContent).toContain('New');
    expect(cards()[16]).toBe(read);
    expect(scrolled).toBeLessThan(before - 50);
    expect(top()).toBeCloseTo(scrolled, 0);
  });

  it('keeps the page when the API fails', async () => {
    const answer = new Subject<object>();
    const harness = await open(unit('From HTML'), answer);
    answer.error({ status: 500 });
    harness.detectChanges();

    expect(text(harness)).toContain('From HTML');
  });

  for (const { reviews, who, disabled } of [
    { reviews: ['r1'], who: 'someone who reviewed the unit', disabled: true },
    { reviews: ['r2'], who: 'someone who did not', disabled: false },
  ]) {
    it(`shows ${who} the right Review button when the API fails`, async () => {
      const answer = new Subject<object>();
      const user = {
        _id: 'u1',
        reviews,
        likedReviews: [],
        dislikedReviews: [],
        notifications: [],
      };
      const harness = await open(unit('From HTML'), answer, undefined, user);
      answer.error({ status: 500 });
      harness.detectChanges();

      const button = harness.fixture.nativeElement.querySelector(
        'p-button[label="Review"] button'
      ) as HTMLButtonElement;
      expect(button.disabled).toBe(disabled);
    });
  }

  it('ignores a unit that belongs to another page', async () => {
    const harness = await open(
      unit('From HTML'),
      new Subject(),
      '/unit/fit9999'
    );

    expect(text(harness)).not.toContain('From HTML');
  });

  it('goes straight to the 404 page when the server found no unit', async () => {
    const harness = await open(null, new Subject());

    expect(text(harness)).toContain('404 Not Found');
  });
});

describe('holdReview', () => {
  let page: HTMLElement;
  let reviews: HTMLElement;

  const card = () => {
    const element = document.createElement('div');
    element.className = 'review-card';
    element.style.height = '300px';
    return element;
  };
  const top = (element: Element) => element.getBoundingClientRect().top;

  beforeEach(() => {
    page = document.createElement('div');
    page.style.cssText = 'position: fixed; inset: 0';
    // Without the browser's own help
    page.innerHTML = `
      <div class="right-column reviews-scroll" style="height: 100%">
        <div class="p-scrollpanel-content" style="height: 100%; overflow: auto; overflow-anchor: none"></div>
      </div>`;
    document.body.append(page);
    reviews = page.querySelector('.p-scrollpanel-content')!;
    reviews.append(...Array.from({ length: 20 }, card));
    reviews.scrollTop = 1500;
  });

  afterEach(() => page.remove());

  const middleCard = () =>
    Array.from(reviews.children).find(
      (c) => c.getBoundingClientRect().bottom > window.innerHeight / 2
    )!;

  it('keeps the review being read in place when others appear above it', () => {
    const read = middleCard();
    const before = top(read);
    const putBack = holdReview(page, true);
    reviews.prepend(card(), card());
    putBack();

    expect(top(read)).toBeCloseTo(before, 0);
  });

  it('puts the next review in the place of the one being read if that is gone', () => {
    const read = middleCard();
    const next = read.nextElementSibling!;
    const before = top(read);
    const putBack = holdReview(page, true);
    reviews.prepend(card());
    read.remove();
    putBack();

    expect(top(next)).toBeCloseTo(before, 0);
  });

  it('shows the next review if the one being read was long and is gone', () => {
    const read = middleCard() as HTMLElement;
    const next = read.nextElementSibling!;
    read.style.height = '3000px';
    reviews.scrollTop += 2000;
    const putBack = holdReview(page, true);
    read.remove();
    putBack();

    expect(next.getBoundingClientRect().bottom).toBeCloseTo(
      window.innerHeight / 2,
      0
    );
  });

  it('leaves someone alone who has not reached the reviews', () => {
    const column = page.querySelector<HTMLElement>('.right-column')!;
    column.style.marginTop = '60vh';
    const before = reviews.scrollTop;
    const putBack = holdReview(page, true);
    reviews.prepend(card());
    putBack();

    expect(reviews.scrollTop).toBe(before);
  });

  it('shows new reviews to someone at the top', () => {
    reviews.scrollTop = 0;
    const putBack = holdReview(page, true);
    reviews.prepend(card());
    putBack();

    expect(reviews.scrollTop).toBe(0);
  });
});
