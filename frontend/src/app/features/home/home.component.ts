import {
  AfterViewInit,
  Component,
  DestroyRef,
  inject,
  OnDestroy,
  OnInit,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { first, fromEvent, map, startWith } from 'rxjs';

// Constants
import {
  BASE_URL,
  META_AUTHOR,
  META_BASIC_TWITTER_TITLE,
  META_SITENAME,
} from '@shared/constants';
import {
  META_BASIC_TITLE,
  META_HOME_DESCRIPTION,
  META_HOME_KEYWORDS,
  META_HOME_OPEN_GRAPH_DESCRIPTION,
  META_HOME_TWITTER_DESCRIPTION,
} from './home.seo';

// Models
import { ListedUnit } from '@features/units/unit.schema';

// Components
import { FaqComponent } from './faq/faq.component';
import { HeroComponent } from './hero/hero.component';
import { SponsorsComponent } from './sponsors/sponsors.component';
import { VisibleSlidesDirective } from './visible-slides.directive';
import { PicnicRugComponent } from '@features/free-time/picnic-rug/picnic-rug.component';
import { GradeStairsComponent } from '@features/grades/grade-stairs/grade-stairs.component';
import { JobStallsComponent } from '@features/jobs/job-stalls/job-stalls.component';
import { NewUnitPostersComponent } from '@features/units/new-units/new-unit-posters/new-unit-posters.component';
import { UnitCardComponent } from '@features/units/unit-card/unit-card.component';

// Modules
import { ButtonModule } from 'primeng/button';
import { CarouselModule } from 'primeng/carousel';
import { DividerModule } from 'primeng/divider';
import { SkeletonModule } from 'primeng/skeleton';

// Services
import { GetUnitService } from '@features/units/get-unit.service';
import { SeoService } from '@shared/seo.service';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [
    CarouselModule,
    VisibleSlidesDirective,
    UnitCardComponent,
    DividerModule,
    ButtonModule,
    SkeletonModule,
    HeroComponent,
    SponsorsComponent,
    NewUnitPostersComponent,
    GradeStairsComponent,
    JobStallsComponent,
    PicnicRugComponent,
    FaqComponent,
  ],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class HomeComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly destroyRef = inject(DestroyRef);
  private readonly narrow = matchMedia('(max-width: 440px)');
  private readonly phone$ = fromEvent(this.narrow, 'change').pipe(
    startWith(null),
    map(() => this.narrow.matches)
  );
  protected readonly phone = toSignal(this.phone$, { requireSync: true });

  // Loading status of popular units fetching
  loading: boolean = true;

  // Stores the popular units to be displayed on the home page
  popularUnits: ListedUnit[] = [];

  // Carousel responsive options (for resizing the popular units carousel)
  responsiveOptions = [
    {
      breakpoint: '1400px',
      numVisible: 2,
      numScroll: 1,
    },
    {
      breakpoint: '990px',
      numVisible: 1,
      numScroll: 1,
    },
  ];

  constructor(
    private router: Router,
    private getUnitService: GetUnitService,
    private seo: SeoService
  ) {}

  ngOnInit() {
    // Set meta tags for SEO
    this.updateMetaTags();
  }

  ngAfterViewInit() {
    this.phone$
      .pipe(
        first((phone) => !phone),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => this.getPopularUnits());
  }

  ngOnDestroy(): void {
    // Remove meta tags when navigating away from home
    this.seo.clear();
  }

  getPopularUnits() {
    this.loading = true;
    this.getUnitService.getPopularUnits().subscribe({
      next: (units) => {
        this.popularUnits = units;

        this.loading = false;
      },
      error: () => {
        this.loading = false;
      },
    });
  }

  navigateTo(nav: string) {
    this.router.navigate([nav]);
  }

  private updateMetaTags(): void {
    this.seo.set(META_BASIC_TITLE, {
      description: META_HOME_DESCRIPTION,
      keywords: META_HOME_KEYWORDS,
      author: META_AUTHOR,
      'og:site_name': META_SITENAME,
      'og:title': META_BASIC_TITLE,
      'og:description': META_HOME_OPEN_GRAPH_DESCRIPTION,
      'og:url': BASE_URL,
      'og:type': 'website',
      'og:locale': 'en_AU',
      'twitter:card': 'summary_large_image',
      'twitter:title': META_BASIC_TWITTER_TITLE,
      'twitter:description': META_HOME_TWITTER_DESCRIPTION,
    });
  }
}
