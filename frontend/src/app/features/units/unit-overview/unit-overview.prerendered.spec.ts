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
import { unitExistsGuard } from './unit-exists.guard';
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
            canMatch: [unitExistsGuard],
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

  // At its worst: the first review on screen, below something else on screen
  it('moves nothing when the API has other reviews than the HTML', async () => {
    const answer = new Subject<object>();
    const sent = unit('From HTML');
    const [review] = sent.reviews;
    const withId = (_id: string, likes: number) => ({ ...review, _id, likes });
    sent.reviews = [5, 9, 7, 4, 8, 6].map((likes) =>
      withId(`r${likes}`, likes)
    );
    const harness = await open(sent, answer);
    const page = harness.fixture.nativeElement as HTMLElement;
    const cards = () =>
      Array.from(page.querySelectorAll<HTMLElement>('app-review-card'));
    const before = cards();
    const seen = [
      ...Array.from(
        page.querySelectorAll(
          '.unit-review-header, .unit-review-header .actions'
        )
      ),
      ...before.map((card) => card.querySelector('.review-card')!),
    ];
    const tops = () =>
      seen.map((e) => Math.round(e.getBoundingClientRect().top));
    window.scrollTo({
      top: before[0].getBoundingClientRect().top - window.innerHeight * 0.6,
      behavior: 'instant',
    });
    const places = tops();

    // r9 is deleted, r4 passes the others in likes and two are new
    const author = { _id: 'u1', username: '\u200b' };
    const reviews = [
      ...[8, 7, 6, 5].map((likes) => withId(`r${likes}`, likes)),
      withId('r4', 50),
      withId('new1', 99),
      withId('new2', 98),
    ].map((r) => ({ ...r, author }));
    answer.next({ ...sent, reviews });
    harness.detectChanges();

    expect(tops()).toEqual(places);
    expect(cards().slice(0, 6)).toEqual(before);
    expect(cards().length).toBe(8);
    expect(getComputedStyle(seen[2]).visibility).toBe('hidden');
    expect(page.querySelector('.review-count')!.textContent).toContain(
      '7 reviews'
    );

    // Sorting asks for another order, so the places are free again
    harness.routeDebugElement!.componentInstance.setSort('most-likes');
    harness.detectChanges();
    expect(cards().length).toBe(7);
    expect(page.querySelector('.is-gone')).toBeNull();
    expect(cards()[2]).toBe(before[5]);
  });

  it('shows the usual order when the reviews are still below the screen', async () => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    const answer = new Subject<object>();
    const harness = await open(unit('From HTML'), answer);
    const page = harness.fixture.nativeElement as HTMLElement;
    page.querySelector<HTMLElement>('.right-column')!.style.marginTop = '100vh';

    const fresh = unit('From API', { _id: 'u1', username: 'abcd0001' });
    fresh.reviews = [{ ...fresh.reviews[0], _id: 'r2', title: 'New' }];
    answer.next(fresh);
    harness.detectChanges();

    expect(page.querySelectorAll('app-review-card').length).toBe(1);
    expect(page.querySelector('app-review-card')!.textContent).toContain('New');
  });

  it('keeps the places in an order chosen before the API answers', async () => {
    const answer = new Subject<object>();
    const sent = unit('From HTML');
    const [review] = sent.reviews;
    sent.reviews = [3, 1, 2].map((n) => ({
      ...review,
      _id: `r${n}`,
      likes: n,
    }));
    const harness = await open(sent, answer);
    const page = harness.fixture.nativeElement as HTMLElement;
    const cards = () => Array.from(page.querySelectorAll('app-review-card'));
    const [r3, r2, r1] = cards();
    r1.scrollIntoView({ behavior: 'instant' });
    harness.routeDebugElement!.componentInstance.setSort('most-dislikes');
    harness.detectChanges();
    expect(cards()).toEqual([r1, r2, r3]);

    const author = { _id: 'u1', username: 'abcd0001' };
    const added = { ...review, _id: 'new', likes: -5 };
    const reviews = [...sent.reviews, added].map((r) => ({ ...r, author }));
    answer.next({ ...sent, reviews });
    harness.detectChanges();
    expect(cards().slice(0, 3)).toEqual([r1, r2, r3]);
  });

  it('leaves no gap once the reviews load again', async () => {
    const answer = new Subject<object>();
    const harness = await open(unit('From HTML'), answer);
    const page = harness.fixture.nativeElement as HTMLElement;
    page
      .querySelector('app-review-card')!
      .scrollIntoView({ behavior: 'instant' });
    const empty = { ...unit('From API'), reviews: [] };
    answer.next(empty);
    harness.detectChanges();
    expect(page.querySelectorAll('.is-gone').length).toBe(1);

    // As after posting, editing or deleting a review
    harness.routeDebugElement!.componentInstance['refreshReviews$'].next();
    answer.next(empty);
    harness.detectChanges();
    expect(page.querySelector('app-review-card')).toBeNull();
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
