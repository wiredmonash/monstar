import { CommonModule } from '@angular/common';
import {
  afterNextRender,
  Component,
  HostListener,
  Injector,
  OnDestroy,
  OnInit,
  ViewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { UnitCardComponent } from '@components/unit-card/unit-card.component';
import { GetUnitService } from '@services/api/get-unit.service';
import { SeoService } from '@services/seo.service';
import { ViewportService } from '@services/viewport.service';
import { CAMPUSES, SEMESTERS } from 'app/shared/models/v2/enums';
import { IUnit } from 'app/shared/models/v2/unit.schema';
import { ButtonModule } from 'primeng/button';
import { Dropdown, DropdownModule } from 'primeng/dropdown';
import { InputSwitchModule } from 'primeng/inputswitch';
import { InputTextModule } from 'primeng/inputtext';
import { MultiSelectModule } from 'primeng/multiselect';
import { PaginatorModule, PaginatorState } from 'primeng/paginator';
import { ScrollTopModule } from 'primeng/scrolltop';
import { SkeletonModule } from 'primeng/skeleton';
import { TooltipModule } from 'primeng/tooltip';
import { Subject } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import {
  BASE_URL,
  META_BASIC_DESCRIPTION,
  META_BASIC_KEYWORDS,
  META_BASIC_OPEN_GRAPH_DESCRIPTION,
  META_BASIC_TWITTER_TITLE,
  META_UNIT_LIST_TITLE,
} from '../../shared/constants/constants';
import { SORT_OPTIONS_LIST } from '../../shared/constants/sort-options';
import {
  FilterData,
  FilteredUnitsResponse,
} from '../../shared/models/v2/unit.model';

const URL_FILTER_KEYS = [
  'faculty',
  'semester',
  'campus',
  'level',
  'reviews',
  'offered',
  'sort',
];

// The unit the list was left for. Outlives the component, which the router destroys.
let openedUnit: string | undefined;

@Component({
  selector: 'app-unit-list',
  standalone: true,
  imports: [
    UnitCardComponent,
    ButtonModule,
    TooltipModule,
    InputTextModule,
    FormsModule,
    PaginatorModule,
    SkeletonModule,
    CommonModule,
    InputSwitchModule,
    DropdownModule,
    MultiSelectModule,
    ScrollTopModule,
  ],
  templateUrl: './unit-list.component.html',
  styleUrl: './unit-list.component.scss',
})
export class UnitListComponent implements OnInit, OnDestroy {
  filteredUnits: IUnit[] = [];
  totalRecords: number = 0;

  // Loading state of unit cards
  loading: boolean = true;

  @ViewChild('sortByDropdown') sortByDropdown!: Dropdown;
  isSortByFocused: boolean = false;
  isSearchFocused: boolean = false;

  // Sort options list for dropdown
  sortOptions = SORT_OPTIONS_LIST;

  allSemesters: string[] = [...SEMESTERS];
  allCampuses: string[] = [...CAMPUSES];
  // Shorter names and a pastel each, so the ten tiles fit one row
  facultyTiles = [
    ['Art, Design and Architecture', 'Art, Design & Architecture', '#ffd3c2'],
    ['Arts', 'Arts', '#ffd6e7'],
    ['Business and Economics', 'Business & Economics', '#fff0a3'],
    ['Education', 'Education', '#c8eed9'],
    ['Engineering', 'Engineering', '#ffc9a8'],
    ['Information Technology', 'Information Technology', '#dad4ff'],
    ['Law', 'Law', '#f0dcc0'],
    [
      'Medicine, Nursing and Health Sciences',
      'Medicine, Nursing & Health',
      '#ffc4cc',
    ],
    ['Pharmacy and Pharmaceutical Sciences', 'Pharmacy', '#dfe8b8'],
    ['Science', 'Science', '#c9e4ff'],
  ].map(([value, label, tone]) => ({ value, label, tone }));
  allLevels: string[] = ['1', '2', '3', '4', '5', '6'];

  get viewportType() {
    return this.viewportService.type();
  }

  // Debouncing search
  private $$debounchedSearch = new Subject<string>();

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

  constructor(
    private unitService: GetUnitService,
    private seo: SeoService,
    private viewportService: ViewportService,
    private route: ActivatedRoute,
    private router: Router,
    private injector: Injector
  ) {
    // Only a back or forward return scrolls to the card that was opened
    if (this.router.getCurrentNavigation()?.trigger === 'popstate')
      this.returnTo = openedUnit;
  }

  private returnTo?: string;

  /* ----------------------------- Lifecycle hooks ---------------------------- */

  ngOnInit(): void {
    this.updateMetaTags();

    // Setup debounced search
    this.$$debounchedSearch
      .pipe(
        debounceTime(400), // Wait 400ms after the user stops typing
        distinctUntilChanged() // Only emit if the search string changed
      )
      .subscribe((searchTerm) => {
        this.updateSearchQueryParams(searchTerm);
        this.filterUnits();
      });

    // Subscribe to route parameter changes
    this.route.queryParams.subscribe((params) => {
      if (params['search']) {
        if (this.filterData.search !== params['search']) {
          this.filterData.search = params['search'];
          this.fetchPaginatedUnits();
        }
      } else if (this.filterData.search) {
        this.filterData.search = '';
      }
    });

    // Retrieve the sortBy state from local storage
    const savedSortBy = localStorage.getItem('sortBy');
    if (savedSortBy) this.filterData.sort = savedSortBy;

    // Retrieve the rows per page state from local storage
    const savedRowsPerPage = localStorage.getItem('rowsPerPage');
    if (savedRowsPerPage) this.filterData.limit = JSON.parse(savedRowsPerPage);

    // Retrieve the selected faculty from local storage
    const savedFaculty = localStorage.getItem('selectedFaculty');
    if (savedFaculty)
      this.filterData.selectedFaculties = JSON.parse(savedFaculty);

    // Retrieve the selected semesters from local storage
    const savedSemesters = localStorage.getItem('selectedSemesters');
    if (savedSemesters)
      this.filterData.selectedSemesters = JSON.parse(savedSemesters);

    // Retrieve the selected campuses from local storage
    const savedCampuses = localStorage.getItem('selectedCampuses');
    if (savedCampuses)
      this.filterData.selectedCampuses = JSON.parse(savedCampuses);

    // A shared link's filters win over the ones saved on this device
    const url = this.route.snapshot.queryParamMap;
    const page = parseInt(url.get('page') ?? '', 10) || 1;
    this.filterData.offset = Math.max(page - 1, 0) * this.filterData.limit;
    if (URL_FILTER_KEYS.some((key) => url.has(key))) {
      this.filterData.selectedFaculties = url.getAll('faculty');
      this.filterData.selectedSemesters = url.getAll('semester');
      this.filterData.selectedCampuses = url.getAll('campus');
      this.filterData.selectedLevels = url.getAll('level');
      this.filterData.showReviewed = url.get('reviews') === 'yes';
      this.filterData.showUnreviewed = url.get('reviews') === 'no';
      this.filterData.hideNoOfferings = url.has('offered');
      this.filterData.sort = url.get('sort') ?? this.filterData.sort;
    }

    // Fetches the paginated units from the backend
    this.fetchPaginatedUnits();
  }

  ngOnDestroy(): void {
    this.seo.clear();

    // Read off the navigation: the list is gone before a card's click can bubble
    openedUnit = this.router
      .getCurrentNavigation()
      ?.extractedUrl.toString()
      .match(/^\/unit\/([^/?#]+)/)?.[1];

    // Unsubscribe from the debounced search
    this.$$debounchedSearch.complete();
  }

  /* --------------------- Paginations and units retrieval -------------------- */

  fetchPaginatedUnits() {
    this.loading = true;

    this.unitService.getUnitsFiltered(this.filterData).subscribe({
      next: (response: FilteredUnitsResponse) => {
        this.filteredUnits = response.units;
        this.totalRecords = response.total;
        this.loading = false;
        if (this.returnTo) this.showOpenedCard(this.returnTo);
        this.returnTo = undefined;
      },
      error: (error) => {
        if (error.statusCode == 404) {
          this.filteredUnits = [];
          this.totalRecords = 0;
        }
        this.loading = false;
      },
    });
  }

  /** Scrolls to the card the student came back from and flashes it once. */
  private showOpenedCard(unitCode: string) {
    afterNextRender(
      () => {
        const card = document.querySelector(
          `[data-unit="${CSS.escape(unitCode)}"]`
        );
        if (!card) return;
        this.slide(() =>
          card.scrollIntoView({ block: 'center', behavior: 'instant' })
        );
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        card.animate([{ filter: 'brightness(1.8)' }, { filter: 'none' }], {
          duration: 900,
          easing: 'ease-out',
        });
      },
      { injector: this.injector }
    );
  }

  onSearchInput() {
    this.$$debounchedSearch.next(this.filterData.search);
  }

  updateSearchQueryParams(searchTerm: string) {
    if (searchTerm) {
      this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { search: searchTerm },
        queryParamsHandling: 'merge',
      });
    } else {
      this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { search: null },
        queryParamsHandling: 'merge',
      });
    }
  }

  /**
   * * Updates the filteredUnits array based on the current search query
   *
   * - Updates the URL with the current search
   * - Removes old local storage items
   * - Saves current filters to local storage
   * - Fetches the units
   */
  filterUnits() {
    // Remove old local storage items
    localStorage.removeItem('selectedFaculty');
    localStorage.removeItem('selectedSemesters');
    localStorage.removeItem('selectedCampuses');
    // Save filters to local storage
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
    this.syncUrl();
    this.fetchPaginatedUnits();
  }

  /** Mirrors the filters into the query string so the list can be shared. */
  private syncUrl() {
    const f = this.filterData;
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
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
      replaceUrl: true,
    });
  }

  /** A picker's words in the sentence: the first pick, then how many more. */
  phrase(picked: string[] | null, none: string) {
    if (!picked?.length) return none;
    return picked.length > 1 ? `${picked[0]} +${picked.length - 1}` : picked[0];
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

  /**
   * Handle paginator page change.
   */
  onPageChange(event: PaginatorState) {
    this.filterData.offset = event.first ?? 0;
    if (event.rows) this.filterData.limit = event.rows;
    localStorage.setItem('rowsPerPage', JSON.stringify(this.filterData.limit));
    this.fetchPaginatedUnits();
    afterNextRender(
      () => {
        this.slide(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        // After the slide, so the router's own scroll to top can't cut it short
        this.syncUrl();
      },
      { injector: this.injector }
    );
  }

  /**
   * Run an instant scroll, then slide the page in from where it was.
   *
   * Reads as a smooth scroll, but the scroll itself is instant, so user input
   * can't cancel it and Firefox can't drop it mid re-render.
   */
  private slide(scroll: () => void) {
    const from = window.scrollY;
    scroll();
    const moved = window.scrollY - from;
    if (!moved) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    document
      .querySelectorAll('nav.navbar, .wrapper > main, .wrapper > footer')
      .forEach((el) =>
        el.animate(
          [{ transform: `translateY(${moved}px)` }, { transform: 'none' }],
          { duration: 400, easing: 'ease-out' }
        )
      );
  }

  /**
   * Save the sortBy dropdown option
   */
  onSortByChange() {
    localStorage.setItem('sortBy', this.filterData.sort);
    this.syncUrl();
    this.fetchPaginatedUnits(); // Refetch units
  }

  /* --------------------------- Keyboard shortcuts --------------------------- */

  /**
   * Handles focusing via keybinds
   *
   * - CTRL + K: Focuses on search bar
   * - CTRL + F: Focuses on sort by dropdown
   * - Escape: Unfocuses all elements
   * - Enter: Searches if focused on search bar
   *
   * @HostListener
   * @param event Keyboard event
   */
  @HostListener('window:keydown', ['$event'])
  handleKeyboardEvent(event: KeyboardEvent) {
    // Search bar html element
    const searchInput = document.getElementById(
      'searchInput'
    ) as HTMLInputElement;

    // Focuses on search bar
    if (event.ctrlKey && event.key === 'k') {
      event.preventDefault();
      if (searchInput) {
        searchInput.focus();
        this.sortByDropdown.hide();
      }
    }
    // Focuses on sort by dropdown
    if (event.ctrlKey && event.key === 'f') {
      event.preventDefault();
      if (this.sortByDropdown) {
        if (!this.isSortByFocused) {
          this.sortByDropdown.focus();
          this.sortByDropdown.show();
          this.isSortByFocused = true;
        } else {
          this.sortByDropdown.hide();
          this.isSortByFocused = false;
        }
      }
    }
    // Unfocuses on all
    if (event.key === 'Escape') {
      event.preventDefault();
      const activeElement = document.activeElement as HTMLElement;
      if (activeElement) activeElement.blur();
    }
    if (event.key == 'Enter') {
      if (this.isSearchFocused && this.filterData.search) {
        this.filterUnits();
      }
    }
  }

  /* ---------------------------- SEO meta tagging ---------------------------- */

  private updateMetaTags(): void {
    const pageUrl = `${BASE_URL}/list`;

    this.seo.set(
      META_UNIT_LIST_TITLE,
      {
        description: META_BASIC_DESCRIPTION,
        keywords: META_BASIC_KEYWORDS,
        'og:title': META_UNIT_LIST_TITLE,
        'og:description': META_BASIC_OPEN_GRAPH_DESCRIPTION,
        'og:url': pageUrl,
        'og:type': 'website',
        'twitter:card': 'summary',
        'twitter:title': META_BASIC_TWITTER_TITLE,
        'twitter:description': META_BASIC_DESCRIPTION,
      },
      this.filterData.search
        ? `${pageUrl}?search=${encodeURIComponent(this.filterData.search)}`
        : pageUrl
    );
  }
}
