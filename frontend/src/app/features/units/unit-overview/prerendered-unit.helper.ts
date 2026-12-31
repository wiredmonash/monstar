import { makeStateKey, TransferState } from '@angular/core';
import { Router, Scroll } from '@angular/router';
import { IReviewAuthorPopulated } from '@features/reviews/review.schema';
import { asapScheduler, first, observeOn } from 'rxjs';
import { IPrerenderedUnit, IUnitDeeplyPopulated } from '../unit.schema';
import { PlacedReview } from './prerendered-unit.types';

export const UNIT_KEY = makeStateKey<IPrerenderedUnit | null | undefined>(
  'unit'
);
const ZERO_WIDTH_SPACE = '\u200b';
const COLUMNS = ['.left-column-scroll', '.reviews-scroll'].map(
  (column) => `${column} .p-scrollpanel-content`
);

let lastWindowTop = 0;
let lastColumnTops: number[] = [];

if (document.getElementById('ng-state')) {
  const rememberScroll = () => {
    lastWindowTop = window.scrollY;
    lastColumnTops = COLUMNS.map(
      (column) => document.querySelector(column)?.scrollTop ?? 0
    );
  };
  rememberScroll();
  window.addEventListener('scroll', rememberScroll, {
    capture: true,
    passive: true,
  });
}

export function takePrerenderedUnit(
  state: TransferState,
  unitCode: string
): IUnitDeeplyPopulated | undefined {
  const unit = state.get(UNIT_KEY, undefined);
  state.remove(UNIT_KEY);
  if (unit?.unitCode !== unitCode.toLowerCase()) return undefined;

  const author = { _id: '', username: ZERO_WIDTH_SPACE };
  return {
    ...unit,
    reviews: unit.reviews.map((review) => ({ ...review, author })),
  };
}

export function keepScrollPosition(router: Router) {
  const top = lastWindowTop;
  const restore = () => window.scrollTo({ top, behavior: 'instant' });

  restore();
  lastColumnTops.forEach((columnTop, i) =>
    document
      .querySelector(COLUMNS[i])
      ?.scrollTo({ top: columnTop, behavior: 'instant' })
  );
  router.events
    .pipe(
      first((event) => event instanceof Scroll, null),
      observeOn(asapScheduler)
    )
    .subscribe(restore);
}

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
