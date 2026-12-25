import { Injectable } from '@angular/core';
import { environment } from 'environments/environment';
import { Subject } from 'rxjs';
import { reviewedAt } from '@features/reviews/reviewed-at';
import { FilterData } from '../unit.model';
import type { FoundUnits, UnitIndex } from './unit-index';

const INDEX = `${environment.apiV2Url}/units/index`;
const LIVE = `${environment.apiV2Url}/units/live`;

// Change the number when the shape of either response changes
const CACHE = 'units-1';
const CACHED_FLAG = 'unitIndexCached';

// The CDN may serve /units/live up to five minutes old (unit.controller.ts in
// the backend), so for longer than that each request needs its own address: one
// that overtakes the review must not leave its answer to the next
const REVIEW_SETTLES_MS = 10 * 60 * 1000;

/**
 * Keeps a copy of every unit's searchable fields on this device, so the list
 * answers without the network. Until the first download is in, or where it
 * can't be, `find` returns nothing and the caller asks the backend.
 */
@Injectable({ providedIn: 'root' })
export class UnitIndexService {
  /** Emits when `find` has new answers. */
  readonly changed$ = new Subject<void>();

  private index?: UnitIndex;
  private shown = { index: '', live: '' };

  get isReady() {
    return !!this.index;
  }

  /** Whether an earlier visit left a copy that `open` can read. */
  get isCached() {
    return !this.index && !!localStorage.getItem(CACHED_FLAG);
  }

  find(filters: FilterData): FoundUnits | undefined {
    return this.index?.find(filters);
  }

  /** Reads the copy on this device. Never rejects. */
  async open() {
    try {
      const cache = await caches.open(CACHE);
      const [index, live] = await Promise.all(
        [INDEX, LIVE].map(async (url) => (await cache.match(url))?.text())
      );
      if (index && live) await this.show(index, live);
    } catch {
      // Storage is blocked or damaged: the download below replaces it
    }
  }

  /** Downloads what changed. Never rejects. */
  async refresh() {
    const connection = (navigator as { connection?: { saveData?: boolean } })
      .connection;
    // The download pays off after a few searches, which is not ours to decide
    if (!this.index && connection?.saveData) return;

    try {
      const now = Date.now();
      const ownReview = now - reviewedAt() < REVIEW_SETTLES_MS;
      const [index, live] = await Promise.all(
        [INDEX, ownReview ? `${LIVE}?at=${now}` : LIVE].map(async (url) => {
          const response = await fetch(url);
          if (!response.ok) throw new Error(`${response.status} from ${url}`);
          return response.text();
        })
      );
      const changed = await this.show(index, live);
      if (!changed) return;

      this.changed$.next();
      const cache = await caches.open(CACHE);
      await Promise.all([
        cache.put(INDEX, new Response(index)),
        cache.put(LIVE, new Response(live)),
      ]);
      localStorage.setItem(CACHED_FLAG, '1');
    } catch {
      // Offline or no storage: keep answering from what we have
    }
  }

  private async show(index: string, live: string) {
    const { shown } = this;
    if (this.index && shown.index === index && shown.live === live)
      return false;

    // Downloaded with the first index, so that no other page carries it
    const { UnitIndex } = await import('./unit-index');
    if (!this.index || shown.index !== index)
      this.index = new UnitIndex(JSON.parse(index));
    this.index.setLive(JSON.parse(live));
    this.shown = { index, live };
    // Ready before the first typo, which would otherwise wait for it
    const whenIdle = window.requestIdleCallback ?? window.setTimeout;
    whenIdle(() => this.index?.prepareTypos());
    return true;
  }
}
