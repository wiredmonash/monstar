import { CommonModule } from '@angular/common';
import {
  afterNextRender,
  Component,
  HostListener,
  Injector,
  isDevMode,
  NgZone,
  OnDestroy,
  OnInit,
  ViewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { UnitCardComponent } from '../unit-card/unit-card.component';
import { SeoService } from '@shared/seo.service';
import { ViewportService } from '@shared/viewport.service';
import { CAMPUSES, SEMESTER_GROUPS } from '../enums';
import { ButtonModule } from 'primeng/button';
import { Dropdown, DropdownModule } from 'primeng/dropdown';
import { InputSwitchModule } from 'primeng/inputswitch';
import { InputTextModule } from 'primeng/inputtext';
import { MultiSelectModule } from 'primeng/multiselect';
import { PaginatorModule, PaginatorState } from 'primeng/paginator';
import { ScrollTopModule } from 'primeng/scrolltop';
import { SkeletonModule } from 'primeng/skeleton';
import { TooltipModule } from 'primeng/tooltip';
import { take } from 'rxjs';
import {
  META_BASIC_DESCRIPTION,
  META_BASIC_KEYWORDS,
  META_BASIC_OPEN_GRAPH_DESCRIPTION,
  META_UNIT_LIST_TITLE,
} from './unit-list.seo';
import { BASE_URL, META_BASIC_TWITTER_TITLE } from '@shared/constants';
import { keepForOffline } from './offline';
import { SORT_OPTIONS_LIST } from './sort-options';
import { UnitDiscoveryService } from './unit-discovery.service';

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
  providers: [UnitDiscoveryService],
  templateUrl: './unit-list.component.html',
  styleUrl: './unit-list.component.scss',
})
export class UnitListComponent implements OnInit, OnDestroy {
  @ViewChild('sortByDropdown') sortByDropdown!: Dropdown;
  isSortByFocused: boolean = false;
  isSearchFocused: boolean = false;

  // Sort options list for dropdown
  sortOptions = SORT_OPTIONS_LIST;

  semesterGroups = [...SEMESTER_GROUPS];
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

  get filterData() {
    return this.discovery.filterData;
  }

  constructor(
    public discovery: UnitDiscoveryService,
    private seo: SeoService,
    private viewportService: ViewportService,
    private router: Router,
    private injector: Injector,
    private zone: NgZone
  ) {
    // Only a back or forward return scrolls to the card that was opened
    if (this.router.getCurrentNavigation()?.trigger === 'popstate')
      this.returnTo = openedUnit;
  }

  private returnTo?: string;
  private offlineTimer?: number;

  /* ----------------------------- Lifecycle hooks ---------------------------- */

  ngOnInit(): void {
    this.updateMetaTags();

    this.discovery.loaded$.pipe(take(1)).subscribe(() => {
      if (this.returnTo) this.showOpenedCard(this.returnTo);
    });
    this.discovery.start();

    if (!isDevMode())
      this.zone.runOutsideAngular(() => {
        this.offlineTimer = window.setTimeout(() => {
          const whenIdle = window.requestIdleCallback ?? window.setTimeout;
          whenIdle(() => keepForOffline());
        }, 8000);
      });
  }

  ngOnDestroy(): void {
    this.seo.clear();
    clearTimeout(this.offlineTimer);

    // Read off the navigation: the list is gone before a card's click can bubble
    openedUnit = this.router
      .getCurrentNavigation()
      ?.extractedUrl.toString()
      .match(/^\/unit\/([^/?#]+)/)?.[1];
  }

  /* -------------------------- Paging and scrolling -------------------------- */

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

  /** A picker's words in the sentence: the first pick, then how many more. */
  phrase(picked: string[] | null, none: string) {
    if (!picked?.length) return none;
    return picked.length > 1 ? `${picked[0]} +${picked.length - 1}` : picked[0];
  }

  /**
   * Handle paginator page change.
   */
  onPageChange(event: PaginatorState) {
    this.discovery.changePage(event);
    afterNextRender(
      () => {
        this.slide(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        // After the slide, so the router's own scroll to top can't cut it short
        this.discovery.syncUrl();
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
        this.discovery.filterUnits();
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
