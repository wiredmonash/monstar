import { CommonModule } from '@angular/common';
import {
  afterNextRender,
  Component,
  ElementRef,
  Injector,
  NgZone,
  OnDestroy,
  OnInit,
  ViewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  Event,
  NavigationEnd,
  NavigationStart,
  Router,
  Scroll,
} from '@angular/router';
import { UnitCardComponent } from '../unit-card/unit-card.component';
import { SeoService } from '@shared/seo.service';
import { ViewportService } from '@shared/viewport.service';
import { CAMPUSES, SEMESTER_GROUPS } from '../enums';
import { ButtonModule } from 'primeng/button';
import { Dropdown, DropdownModule } from 'primeng/dropdown';
import { InputSwitchModule } from 'primeng/inputswitch';
import { InputTextModule } from 'primeng/inputtext';
import { MultiSelectModule } from 'primeng/multiselect';
import { ScrollTopModule } from 'primeng/scrolltop';
import { SkeletonModule } from 'primeng/skeleton';
import { TooltipModule } from 'primeng/tooltip';
import {
  EMPTY,
  filter,
  map,
  of,
  Subscription,
  switchMap,
  take,
  takeUntil,
} from 'rxjs';
import {
  META_BASIC_DESCRIPTION,
  META_BASIC_KEYWORDS,
  META_BASIC_OPEN_GRAPH_DESCRIPTION,
  META_UNIT_LIST_TITLE,
} from './unit-list.seo';
import { BASE_URL, META_BASIC_TWITTER_TITLE } from '@shared/constants';
import { environment } from 'environments/environment';
import { keepForOffline } from './offline';
import { SORT_OPTIONS_LIST } from './sort-options';
import { pathOf, UnitDiscoveryService } from './unit-discovery.service';

// Where the list was left. Kept with its entry in the tab's history, so that
// back, forward and a reload each find their own.
interface Place {
  /** How many units to load */
  shown: number;
  /** The unit to scroll to and how far down the window it was */
  unit?: string;
  top: number;
  opened: boolean;
}

@Component({
  selector: 'app-unit-list',
  standalone: true,
  imports: [
    UnitCardComponent,
    ButtonModule,
    TooltipModule,
    InputTextModule,
    FormsModule,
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
    this.place = this.router.getCurrentNavigation()?.extras.state?.['place'];
  }

  private offlineTimer?: number;
  private place?: Place;
  private untilDestroyed = new Subscription();
  private scrollPause?: number;
  @ViewChild('end') end?: ElementRef<HTMLElement>;
  // Starts the next load two screens or so before the student gets there
  private nearEnd = new IntersectionObserver(
    ([end]) => {
      if (end.isIntersecting) this.zone.run(() => this.discovery.loadMore());
    },
    { rootMargin: '0px 0px 1200px' }
  );

  /* ----------------------------- Lifecycle hooks ---------------------------- */

  ngOnInit(): void {
    this.updateMetaTags();

    // The router scrolls each new page to its top, after the list is drawn
    const arrived = this.router.events
      .pipe(
        filter((event: Event) => event instanceof Scroll),
        // A link to the page it is on only scrolls up
        filter(({ routerEvent }) => routerEvent instanceof NavigationEnd),
        map((): Place | undefined => history.state?.place),
        switchMap((place) => {
          if (!place?.unit) return EMPTY;
          if (!this.discovery.loading) return of(place);
          return this.discovery.loaded$.pipe(
            take(1),
            map(() => place),
            takeUntil(this.discovery.restarted$)
          );
        })
      )
      .subscribe((place) => this.showCard(place));
    this.untilDestroyed.add(arrived);
    this.discovery.loaded$.subscribe(() => this.watchEnd());
    this.discovery.restarted$.subscribe(() => this.backToTop());
    this.discovery.start(this.place?.shown);

    this.zone.runOutsideAngular(() => {
      window.addEventListener('scroll', this.onScroll, { passive: true });
      window.addEventListener('keydown', this.onKeydown);
    });
    const leaving = this.router.events
      .pipe(filter((event: Event) => event instanceof NavigationStart))
      .subscribe(({ url, navigationTrigger }) => {
        clearTimeout(this.scrollPause);
        // Back and forward have moved on to the other page's entry already
        if (navigationTrigger === 'popstate') return;
        if (pathOf(url) !== pathOf(this.router.url))
          this.savePlace(url.match(/^\/unit\/([^/?#]+)/)?.[1]);
      });
    this.untilDestroyed.add(leaving);

    // Only for students who stay on the list, once the page is quiet
    if (environment.production)
      this.zone.runOutsideAngular(() => {
        this.offlineTimer = window.setTimeout(keepForOffline, 8000);
      });
  }

  ngOnDestroy(): void {
    this.seo.clear();
    this.nearEnd.disconnect();
    clearTimeout(this.offlineTimer);
    window.removeEventListener('scroll', this.onScroll);
    window.removeEventListener('keydown', this.onKeydown);
    clearTimeout(this.scrollPause);
    this.untilDestroyed.unsubscribe();
  }

  private onScroll = () => {
    clearTimeout(this.scrollPause);
    this.scrollPause = window.setTimeout(() => {
      if (!this.router.getCurrentNavigation()) this.savePlace();
    }, 400);
  };

  /** Saves the card that was opened, or else the first one in view. */
  private savePlace(opened?: string) {
    // Nothing to see yet, and the place to return to must survive that
    if (this.discovery.loading) return;
    const cards = Array.from(
      document.querySelectorAll<HTMLElement>('[data-unit]')
    );
    const card =
      cards.find(({ dataset }) => opened && dataset['unit'] === opened) ??
      cards.find((el) => el.getBoundingClientRect().top > 0) ??
      cards.at(-1);
    const atTop = !opened && !window.scrollY;
    const place: Place = {
      shown: cards.length,
      unit: atTop ? undefined : card?.dataset['unit'],
      top: card?.getBoundingClientRect().top ?? 0,
      opened: !!opened,
    };
    try {
      history.replaceState({ ...history.state, place }, '');
    } catch {
      // Safari allows 100 of these in 30 seconds
    }
  }

  /* -------------------------- Loading and scrolling ------------------------- */

  /** Loads the next units if the end of the list is still near after a load. */
  private watchEnd() {
    afterNextRender(
      () => {
        // Observing anew reports where the end is, moved or not
        this.nearEnd.disconnect();
        if (this.end) this.nearEnd.observe(this.end.nativeElement);
      },
      { injector: this.injector }
    );
  }

  /** Loads more and moves on to the first new card, as the button goes away. */
  showMore() {
    const shown = this.discovery.filteredUnits.length;
    this.discovery.loaded$
      .pipe(take(1))
      .subscribe(() =>
        afterNextRender(
          () =>
            document
              .querySelectorAll<HTMLElement>('[data-unit] a')
              [shown]?.focus({ preventScroll: true }),
          { injector: this.injector }
        )
      );
    this.discovery.loadMore({ pressed: true });
  }

  /** Shows the start of a list that was filtered or sorted from further down. */
  private backToTop() {
    const results = document.querySelector('.results');
    if (results && results.getBoundingClientRect().bottom < 0)
      this.slide(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  }

  /** Scrolls to where the list was left. An opened card flashes once. */
  private showCard({ unit, top, opened }: Place) {
    afterNextRender(
      () => {
        const card = document.querySelector(
          `[data-unit="${CSS.escape(unit!)}"]`
        );
        if (!card) return;
        this.slide(() =>
          window.scrollBy({
            top: card.getBoundingClientRect().top - top,
            behavior: 'instant',
          })
        );
        if (!opened) return;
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

  /** Other keys must not make Angular check the whole page before they type. */
  private onKeydown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.key === 'Escape' || event.key === 'Enter')
      this.zone.run(() => this.handleKeyboardEvent(event));
  };

  /**
   * Handles focusing via keybinds
   *
   * - CTRL + K: Focuses on search bar
   * - CTRL + F: Focuses on sort by dropdown
   * - Escape: Unfocuses all elements
   * - Enter: Searches if focused on search bar
   *
   * @param event Keyboard event
   */
  private handleKeyboardEvent(event: KeyboardEvent) {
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
