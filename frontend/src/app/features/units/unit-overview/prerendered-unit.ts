import { inject, makeStateKey, TransferState } from '@angular/core';
import { CanMatchFn, Router, Scroll } from '@angular/router';
import { IUser } from '@features/users/user.schema';
import { asapScheduler, first, observeOn } from 'rxjs';
import { IUnitDeeplyPopulated } from '../unit.schema';

// The key and value come from src/unit-page/render.ts
const UNIT_KEY = makeStateKey<IUnitDeeplyPopulated | null | undefined>('unit');

/**
 * Skips the unit page when the server answered that there is no such unit, so
 * the 404 page it sent stays up.
 */
export const unitMayExist: CanMatchFn = () => {
  const state = inject(TransferState);
  if (state.get(UNIT_KEY, undefined) !== null) return true;
  state.remove(UNIT_KEY); // Says nothing about the next unit
  return false;
};

/**
 * The unit the server put in the HTML of this page. Undefined on any other
 * page, and after the first call. Its reviews carry no authors: those come with
 * the API's answer.
 */
export function takePrerenderedUnit(state: TransferState, unitCode: string) {
  const unit = state.get(UNIT_KEY, undefined);
  state.remove(UNIT_KEY);
  if (unit?.unitCode !== unitCode.toLowerCase()) return undefined;

  // An invisible name holds the line open, where an empty one reads "Anonymous"
  const author = { username: '\u200b' } as IUser;
  return {
    ...unit,
    reviews: unit.reviews.map((review) => ({ ...review, author })),
  };
}

// On wide screens the columns scroll instead of the window
const COLUMNS = ['.left-column-scroll', '.reviews-scroll'].map(
  (column) => `${column} .p-scrollpanel-content`
);
let windowTop = 0;
let columnTops: number[] = [];

// Drawing the page again resets the scroll positions, so follow them until then
if (document.getElementById('ng-state')) {
  const follow = () => {
    windowTop = window.scrollY;
    columnTops = COLUMNS.map(
      (column) => document.querySelector(column)?.scrollTop ?? 0
    );
  };
  follow();
  window.addEventListener('scroll', follow, { capture: true, passive: true });
}

/**
 * Keeps a visitor who scrolled the server's HTML at the same place when Angular
 * draws over it. The router scrolls to the top once as well, right after.
 */
export function keepScrollPosition(router: Router) {
  const top = windowTop;
  const restore = () => window.scrollTo({ top, behavior: 'instant' });

  restore();
  columnTops.forEach((columnTop, i) => {
    document.querySelector(COLUMNS[i])!.scrollTop = columnTop;
  });
  router.events
    .pipe(
      first((event) => event instanceof Scroll, null),
      observeOn(asapScheduler)
    )
    .subscribe(restore);
}

/**
 * Keeps the review in the middle of the screen where it is while newer reviews
 * replace the ones the page came with. Call it before the change, and what it
 * returns once the change is in the DOM. Browsers hold a place too, but by
 * whatever is at the top of the screen, which can be above the first review.
 */
export function holdReview(page: HTMLElement, isSplitView: boolean) {
  const scroller = isSplitView
    ? page.querySelector(COLUMNS[1])!
    : document.documentElement;
  const topOf = (element: Element) => element.getBoundingClientRect().top;
  const middle = window.innerHeight / 2;

  const isReadingReviews =
    scroller.scrollTop > 0 &&
    topOf(page.querySelector('.right-column')!) < middle;
  const cards = Array.from(page.querySelectorAll('.review-card'));
  if (!isReadingReviews || !cards.length) return () => undefined;

  const rest = cards.filter((c) => c.getBoundingClientRect().bottom > middle);
  const held = rest.length ? rest : cards.slice(-1);
  const top = topOf(held[0]);

  return () => {
    const card = held.find((c) => c.isConnected);
    if (!card) return;

    let moved = topOf(card) - top;
    // The one below takes the place of a review that is gone. It can be too
    // short to be seen there, so it reaches the middle of the screen at least
    if (card !== held[0])
      moved = Math.min(moved, card.getBoundingClientRect().bottom - middle);
    scroller.scrollBy({ top: moved, behavior: 'instant' });
  };
}
