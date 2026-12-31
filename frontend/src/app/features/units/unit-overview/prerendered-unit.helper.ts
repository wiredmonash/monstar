import { makeStateKey, TransferState } from '@angular/core';
import { Router, Scroll } from '@angular/router';
import { IReviewAuthorPopulated } from '@features/reviews/review.schema';
import { IUser } from '@features/users/user.schema';
import { asapScheduler, first, observeOn } from 'rxjs';
import { IUnitDeeplyPopulated } from '../unit.schema';
import { PlacedReview } from './prerendered-unit.types';

// The key and value come from src/unit-page/render.ts
export const UNIT_KEY = makeStateKey<IUnitDeeplyPopulated | null | undefined>(
  'unit'
);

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
 * The API's reviews in the places they had in the HTML, so that nothing moves
 * under someone reading. New ones go last, and a deleted one leaves a gap.
 */
export function keepPlaces(
  sent: IReviewAuthorPopulated[],
  reviews: IReviewAuthorPopulated[]
): PlacedReview[] {
  const current = new Map(reviews.map((review) => [review._id, review]));
  const sentIds = new Set(sent.map((review) => review._id));
  return [
    ...sent.map(
      (review) => current.get(review._id) ?? { ...review, isGone: true }
    ),
    ...reviews.filter((review) => !sentIds.has(review._id)),
  ];
}
