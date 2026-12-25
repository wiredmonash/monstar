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
import { PaginatorState } from 'primeng/paginator';
import {
  debounceTime,
  distinctUntilChanged,
  filter,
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

// How long the first units may wait for the copy on this device
const LONGEST_WAIT_MS = 500;

const pathOf = (url: string) => url.split(/[?#]/)[0];

/**
 * The unit list's search, filters, sort and page, and the units they match.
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

  /** Emits each time units arrive, once the fields above hold them. */
  loaded$ = new Subject<void>();

  filterData: FilterData = {
    offset: 0,
    limit: 24,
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

  /** Opens on the choices saved on this device, then follows the URL. */
  start() {
    this.useSort(localStorage.getItem('sortBy'));

    const savedRowsPerPage = localStorage.getItem('rowsPerPage');
    if (savedRowsPerPage) this.filterData.limit = JSON.parse(savedRowsPerPage);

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
      .subscribe(() => this.fetchTyped());
    this.readUrl();
    // Only waits where an earlier visit left a copy, which beats the network.
    // Not for long: opening it needs a script the network may be slow to send
    const opened = this.index.isCached
      ? from(this.index.open())
      : of<void>(undefined);
    let late = false;
    race(opened, timer(LONGEST_WAIT_MS).pipe(tap(() => (late = true))))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.fetchTyped());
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
      .subscribe(() => this.filterUnits());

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
        this.fetchPaginatedUnits();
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
      .subscribe(() => {
        this.filterData.offset = 0;
        this.location.replaceState(
          this.router.serializeUrl(
            this.router.createUrlTree([], this.urlWith(this.filterData.search))
          ),
          '',
          this.location.getState()
        );
      });
  }

  /** Keeps the current sort if this one is unknown, which the backend rejects. */
  private useSort(sort: string | null) {
    if (sort && SORT_OPTIONS_LIST.includes(sort)) this.filterData.sort = sort;
  }

  /** Takes the search, page and filters named in the URL. */
  private readUrl() {
    const url = this.route.snapshot.queryParamMap;
    const page = parseInt(url.get('page') ?? '', 10) || 1;
    this.filterData.search = this.urlSearch;
    this.filterData.offset = Math.max(page - 1, 0) * this.filterData.limit;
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

  /** Fetches the search as typed so far. One not in the URL has no page yet. */
  private fetchTyped() {
    if (this.filterData.search !== this.urlSearch) this.filterData.offset = 0;
    this.fetchPaginatedUnits();
  }

  private fetchPaginatedUnits() {
    // Only the latest request may win
    this.request?.unsubscribe();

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
          // How the backend says that no unit matches
          if (error.status === 404) {
            this.filteredUnits = [];
            this.totalRecords = 0;
            this.close = false;
          }
          this.loading = false;
        },
      });
  }

  onSearchInput() {
    // The index answers each key. The URL and the backend wait for a pause
    if (this.index.isReady) this.fetchTyped();
    this.typed$.next();
  }

  /** Saves the filters and fetches the first page of the new search or filters. */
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

    this.filterData.offset = 0;
    this.syncUrl(this.filterData.search);
    this.fetchPaginatedUnits();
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
        page: f.offset ? Math.floor(f.offset / f.limit) + 1 : null,
      },
      queryParamsHandling: 'merge',
    };
  }

  isPicked(list: 'selectedFaculties' | 'selectedLevels', value: string) {
    return !!this.filterData[list]?.includes(value);
  }

  reviewedIn(faculty: string) {
    return this.index.reviewedIn(faculty);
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
    this.fetchPaginatedUnits();
  }

  /** Leaves the URL to the caller, who calls `syncUrl` once it has scrolled. */
  changePage(event: PaginatorState) {
    this.filterData.offset = event.first ?? 0;
    if (event.rows) this.filterData.limit = event.rows;
    localStorage.setItem('rowsPerPage', JSON.stringify(this.filterData.limit));
    this.fetchPaginatedUnits();
  }
}
