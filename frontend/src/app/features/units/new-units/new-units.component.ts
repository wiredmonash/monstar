import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  viewChildren,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { UpperCasePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, Scroll } from '@angular/router';
import { BASE_URL } from '@shared/constants';
import { DropdownComponent } from '@shared/dropdown/dropdown.component';
import { SeoService } from '@shared/seo.service';
import { ViewportService } from '@shared/viewport.service';
import { filter, take } from 'rxjs';
import { CAMPUSES } from '../enums';
import { facultyOf } from './engine/faculty-of';
import {
  EVERY_CAMPUS,
  rollsOf,
  TAKE_TWO,
  takeTwoRollOf,
  thatFit,
} from './engine/rolls';
import { FacultyArtComponent } from './faculty-art/faculty-art.component';
import { descriptionFor, titleFor } from './new-units.seo';
import { NewUnitsService } from './new-units.service';
import { TakeTwoBoardsComponent } from './take-two-boards/take-two-boards.component';

@Component({
  selector: 'app-new-units',
  standalone: true,
  imports: [
    DropdownComponent,
    FacultyArtComponent,
    FormsModule,
    RouterLink,
    TakeTwoBoardsComponent,
    UpperCasePipe,
  ],
  templateUrl: './new-units.component.html',
  styleUrl: './new-units.component.scss',
})
export class NewUnitsComponent {
  private readonly injector = inject(Injector);
  private readonly viewport = inject(ViewportService);
  protected readonly service = inject(NewUnitsService);

  private readonly sections = viewChildren<ElementRef<HTMLElement>>('section');

  private readonly units = computed(() => this.service.units() ?? []);
  protected readonly campuses = computed(() => {
    const taught = this.units()
      .flatMap(({ offerings }) => offerings)
      .map(({ location }) => location);
    return [
      EVERY_CAMPUS,
      ...CAMPUSES.filter((campus) => taught.includes(campus)),
    ];
  });
  protected readonly levels = computed(() =>
    [...new Set(this.units().map(({ level }) => String(level)))]
      .sort()
      .map((value) => ({ label: `Level ${value}`, value }))
  );
  protected readonly faculties = computed(() =>
    [
      ...new Set(this.units().map(({ school }) => facultyOf(school).label)),
    ].sort()
  );

  private readonly found = computed(() =>
    thatFit(this.units(), this.service.choices())
  );
  protected readonly count = computed(() => this.found().length);
  protected readonly takeTwo = computed(() =>
    takeTwoRollOf(thatFit(this.service.takeTwos(), this.service.choices()))
  );
  protected readonly rolls = computed(() => [
    ...rollsOf(this.found()),
    ...(this.takeTwo().count ? [this.takeTwo()] : []),
  ]);
  protected readonly TAKE_TWO = TAKE_TWO;
  protected readonly hasTabs = computed(
    () => this.viewport.type() !== 'desktop'
  );
  protected readonly shown = computed(() => {
    const filled = this.rolls().filter(({ count }) => count);
    if (!this.hasTabs()) {
      return this.takeTwo().count && !this.count() ? filled : this.rolls();
    }
    const open = filled.find(({ tab }) => tab === this.service.openTab());
    return [open ?? filled[0] ?? this.rolls()[0]];
  });

  constructor() {
    this.service.load();

    inject(Router)
      .events.pipe(
        filter((event) => event instanceof Scroll),
        take(1),
        takeUntilDestroyed()
      )
      .subscribe(({ position }) => {
        if (!position) return;
        afterNextRender(
          () => window.scrollTo({ top: position[1], behavior: 'instant' }),
          { injector: this.injector }
        );
      });

    const seo = inject(SeoService);
    const url = `${BASE_URL}/new-units`;
    effect(() => {
      const title = titleFor(this.service.year());
      const description = descriptionFor(this.service.year());
      seo.set(
        title,
        {
          description,
          'og:title': title,
          'og:description': description,
          'og:url': url,
          'twitter:title': title,
          'twitter:description': description,
        },
        url
      );
    });
    inject(DestroyRef).onDestroy(() => seo.clear());
  }

  protected showTakeTwo() {
    this.service.openTab.set(TAKE_TWO);
    afterNextRender(
      () => {
        const section = this.sections().at(-1)?.nativeElement;
        section?.focus({ preventScroll: true });
        section?.scrollIntoView();
      },
      { injector: this.injector }
    );
  }
}
