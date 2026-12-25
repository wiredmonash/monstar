import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ActivatedRoute,
  Event,
  NavigationStart,
  Router,
  UrlCreationOptions,
} from '@angular/router';
import {
  debounceTime,
  distinctUntilChanged,
  filter,
  finalize,
  from,
  map,
  of,
  race,
  Subject,
  Subscription,
  tap,
  timer,
} from 'rxjs';
import { GetUnitService } from '../get-unit.service';
import { FilterData, FilteredUnitsResponse } from '../unit.model';
import { UnitCardData } from '../unit.schema';
import { SORT_OPTIONS_LIST } from './sort-options';
import { UnitIndexService } from './unit-index.service';

const URL_FILTER_KEYS = [
  'faculty',
  'semester',
  'campus',
  'level',
  'reviews',
  'offered',
  'sort',
];

// How many units each load adds. The backend is asked for a screenful at a time.
// The index has them already, so there it is what one frame can draw.
const FROM_BACKEND = 24;
const drawnAtOnce = () => (window.innerWidth < 768 ? 4 : 8);

// Scrolling loads this many units, then a button does, so that the footer can
// be reached
const BEFORE_BUTTON = 120;

// The most units the backend sends at once, less than its limit of 100
const MOST_FROM_BACKEND = 96;

// How long the first units may wait for the copy on this device
const LONGEST_WAIT_MS = 500;

export const pathOf = (url: string) => url.split(/[?#]/)[0];

/**
 * The unit list's search, filters and sort, and the units they match so far.
 * Keeps them in step with the URL and the choices saved on this device.
 *
 * The page provides it, so its state dies with the page.
 */
@Injectable()
export class UnitDiscoveryService {
  private unitService = inject(GetUnitService);
  private index = inject(UnitIndexService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private location = inject(Location);
  private destroyRef = inject(DestroyRef);

  filteredUnits: UnitCardData[] = [];
  totalRecords: number = 0;
  /** The units only come close to the search. */
  close = false;
  loading: boolean = true;
  loadingMore = false;
  /** The units could not be loaded, so nobody knows what matches. */
  failed = false;
  // Scrolling loads units up to this many
  private scrollsTo = BEFORE_BUTTON;
  // How many units the student had here before, 0 on a new visit
  private returnsTo = 0;

  /** Emits each time units arrive, once the fields above hold them. */
  loaded$ = new Subject<void>();

  /** Emits when a filter or sort starts the list over. */
  restarted$ = new Subject<void>();

  filterData: FilterData = {
    offset: 0,
    limit: FROM_BACKEND,
    search: '',
    sort: 'Most Reviews',
    showReviewed: false,
    showUnreviewed: false,
    hideNoOfferings: false,
    selectedFaculties: [],
    selectedSemesters: [],
    selectedCampuses: [],
    selectedLevels: [],
  };

  private typed$ = new Subject<void>();
  private request?: Subscription;

  private get urlSearch() {
    return this.route.snapshot.queryParamMap.get('search') ?? '';
  }

  /**
   * Opens on the choices saved on this device, then follows the URL.
   * @param shown how many units a returning student had on the page
   */
  start(shown = 0) {
    this.useSort(localStorage.getItem('sortBy'));

    const savedFaculty = localStorage.getItem('selectedFaculty');
    if (savedFaculty)
      this.filterData.selectedFaculties = JSON.parse(savedFaculty);

    const savedSemesters = localStorage.getItem('selectedSemesters');
    if (savedSemesters)
      this.filterData.selectedSemesters = JSON.parse(savedSemesters);

    const savedCampuses = localStorage.getItem('selectedCampuses');
    if (savedCampuses)
      this.filterData.selectedCampuses = JSON.parse(savedCampuses);

    this.index.changed$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        // Keeps what a student has scrolled past where it is
        this.filterData.limit = Math.max(
          drawnAtOnce(),
          this.loading ? this.returnsTo : this.filteredUnits.length
        );
        this.fetchUnits();
      });
    this.readUrl();
    // Only waits where an earlier visit left a copy, which beats the network.
    // Not for long: opening it needs a script the network may be slow to send
    const opened = this.index.isCached
      ? from(this.index.open())
      : of<void>(undefined);
    let late = false;
    race(opened, timer(LONGEST_WAIT_MS).pipe(tap(() => (late = true))))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.restart(shown));
    opened.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      // Its answer may still beat the backend's
      if (late && this.index.isReady) this.index.changed$.next();
      this.index.refresh();
    });

    this.typed$
      .pipe(
        debounceTime(400), // Wait 400ms after the user stops typing
        filter(() => this.filterData.search !== this.urlSearch),
        // Searching would cancel a card's click while its page downloads
        filter(() => !this.router.getCurrentNavigation()),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => {
        // The index has shown the units already
        if (this.index.isReady) this.syncUrl(this.filterData.search);
        else this.filterUnits();
      });

    // Back, forward and links change the search without typing
    this.route.queryParams
      .pipe(
        map(() => this.urlSearch),
        // Other params change too, which must not undo a half-typed search
        distinctUntilChanged(),
        filter((search) => search !== this.filterData.search),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => {
        this.readUrl();
        const { extras } = this.router.getCurrentNavigation() ?? {};
        this.restart(extras?.state?.['place']?.shown);
      });

    // A card clicked while the URL still waits for a pause in the typing:
    // going back must find the search that showed the card
    this.router.events
      .pipe(
        filter((event: Event) => event instanceof NavigationStart),
        filter(({ navigationTrigger }) => navigationTrigger !== 'popstate'),
        filter(({ url }) => pathOf(url) !== pathOf(this.router.url)),
        filter(() => this.filterData.search !== this.urlSearch),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() =>
        this.location.replaceState(
          this.router.serializeUrl(
            this.router.createUrlTree([], this.urlWith(this.filterData.search))
          ),
          '',
          this.location.getState()
        )
      );
  }

  /** Keeps the current sort if this one is unknown, which the backend rejects. */
  private useSort(sort: string | null) {
    if (sort && SORT_OPTIONS_LIST.includes(sort)) this.filterData.sort = sort;
  }

  /** Takes the search and filters named in the URL. */
  private readUrl() {
    const url = this.route.snapshot.queryParamMap;
    this.filterData.search = this.urlSearch;
    // A shared link's filters win over the ones saved on this device
    if (URL_FILTER_KEYS.some((key) => url.has(key))) {
      this.filterData.selectedFaculties = url.getAll('faculty');
      this.filterData.selectedSemesters = url.getAll('semester');
      this.filterData.selectedCampuses = url.getAll('campus');
      this.filterData.selectedLevels = url.getAll('level');
      this.filterData.showReviewed = url.get('reviews') === 'yes';
      this.filterData.showUnreviewed = url.get('reviews') === 'no';
      this.filterData.hideNoOfferings = url.has('offered');
      this.useSort(url.get('sort'));
    }
  }

  /** Fetches the first units of a new search, filter or sort. */
  private restart(shown = 0) {
    this.returnsTo = shown;
    this.scrollsTo = BEFORE_BUTTON;
    this.filterData.limit = this.index.isReady
      ? Math.max(shown, drawnAtOnce())
      : Math.min(Math.max(shown, FROM_BACKEND), MOST_FROM_BACKEND);
    this.fetchUnits();
  }

  get hasMore() {
    return !this.loading && this.filteredUnits.length < this.totalRecords;
  }

  /** Whether more units load by scrolling. Otherwise a button loads them. */
  get scrollLoads() {
    return this.filteredUnits.length < this.scrollsTo;
  }

  /** Adds the next units below the ones shown. */
  loadMore({ pressed = false } = {}) {
    const shown = this.filteredUnits.length;
    if (pressed) this.scrollsTo = shown + BEFORE_BUTTON;
    if (!this.hasMore || this.loadingMore || !this.scrollLoads) return;

    if (this.index.isReady) {
      this.filterData.limit = shown + drawnAtOnce();
      this.fetchUnits();
    } else {
      this.loadingMore = true;
      this.request = this.unitService
        .getUnitsFiltered({
          ...this.filterData,
          offset: shown,
          limit: FROM_BACKEND,
        })
        .pipe(
          finalize(() => (this.loadingMore = false)),
          takeUntilDestroyed(this.destroyRef)
        )
        .subscribe({
          next: ({ units }) => {
            this.filteredUnits = [...this.filteredUnits, ...units];
            this.loadingMore = false;
            this.loaded$.next();
          },
          // The button tries again
          error: () => (this.scrollsTo = 0),
        });
    }
  }

  private fetchUnits() {
    // Only the latest request may win
    this.request?.unsubscribe();
    this.failed = false;

    const found = this.index.find(this.filterData);
    if (found) {
      this.filteredUnits = found.units;
      this.totalRecords = found.total;
      this.close = found.close;
      this.loading = false;
      this.loaded$.next();
      return;
    }

    this.loading = true;
    this.request = this.unitService
      .getUnitsFiltered(this.filterData)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response: FilteredUnitsResponse) => {
          this.filteredUnits = response.units;
          this.totalRecords = response.total;
          this.close = false;
          this.loading = false;
          this.loaded$.next();
        },
        error: (error: HttpErrorResponse) => {
          // 404 is how the backend says that no unit matches
          this.failed = error.status !== 404;
          this.filteredUnits = [];
          this.totalRecords = 0;
          this.close = false;
          this.loading = false;
        },
      });
  }

  /** Tries again after the units failed to load. */
  retry() {
    this.restart(this.returnsTo);
  }

  onSearchInput() {
    // The index answers each key. The URL and the backend wait for a pause
    if (this.index.isReady) this.restart();
    this.typed$.next();
  }

  /** Saves the filters and fetches the first units of the new search or filters. */
  filterUnits() {
    localStorage.removeItem('selectedFaculty');
    localStorage.removeItem('selectedSemesters');
    localStorage.removeItem('selectedCampuses');
    if (this.filterData.selectedFaculties)
      localStorage.setItem(
        'selectedFaculty',
        JSON.stringify(this.filterData.selectedFaculties)
      );
    if (this.filterData.selectedSemesters)
      localStorage.setItem(
        'selectedSemesters',
        JSON.stringify(this.filterData.selectedSemesters)
      );
    if (this.filterData.selectedCampuses)
      localStorage.setItem(
        'selectedCampuses',
        JSON.stringify(this.filterData.selectedCampuses)
      );

    this.syncUrl(this.filterData.search);
    this.restart();
    this.restarted$.next();
  }

  /**
   * Mirrors the filters into the query string so the list can be shared.
   * A new search gets its own history entry, anything else replaces this one.
   */
  syncUrl(search = this.urlSearch) {
    this.router.navigate([], {
      ...this.urlWith(search),
      replaceUrl: search === this.urlSearch,
    });
  }

  private urlWith(search: string): UrlCreationOptions {
    const f = this.filterData;
    return {
      relativeTo: this.route,
      queryParams: {
        search: search || null,
        faculty: f.selectedFaculties,
        semester: f.selectedSemesters,
        campus: f.selectedCampuses,
        level: f.selectedLevels,
        reviews: f.showReviewed ? 'yes' : f.showUnreviewed ? 'no' : null,
        offered: f.hideNoOfferings ? 'yes' : null,
        sort: f.sort,
        // Links from when the list had pages
        page: null,
      },
      queryParamsHandling: 'merge',
    };
  }

  isPicked(list: 'selectedFaculties' | 'selectedLevels', value: string) {
    return !!this.filterData[list]?.includes(value);
  }

  togglePick(list: 'selectedFaculties' | 'selectedLevels', value: string) {
    const picked = this.filterData[list] ?? [];
    this.filterData[list] = picked.includes(value)
      ? picked.filter((v) => v !== value)
      : [...picked, value];
    this.filterUnits();
  }

  get hasFilters() {
    const f = this.filterData;
    return !!(
      f.selectedFaculties?.length ||
      f.selectedSemesters?.length ||
      f.selectedCampuses?.length ||
      f.selectedLevels?.length ||
      f.showReviewed ||
      f.showUnreviewed ||
      f.hideNoOfferings
    );
  }

  clearFilters() {
    Object.assign(this.filterData, {
      selectedFaculties: [],
      selectedSemesters: [],
      selectedCampuses: [],
      selectedLevels: [],
      showReviewed: false,
      showUnreviewed: false,
      hideNoOfferings: false,
    });
    this.filterUnits();
  }

  onSortByChange() {
    localStorage.setItem('sortBy', this.filterData.sort);
    this.syncUrl();
    this.restart();
    this.restarted$.next();
  }
}
