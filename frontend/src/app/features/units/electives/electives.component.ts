import { Location } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, Scroll } from '@angular/router';
import { BASE_URL } from '@shared/constants';
import { DropdownComponent } from '@shared/dropdown/dropdown.component';
import { SeoService } from '@shared/seo.service';
import { filter, take } from 'rxjs';
import { ElectiveWallComponent } from './elective-wall/elective-wall.component';
import {
  META_ELECTIVES_DESCRIPTION,
  META_ELECTIVES_TITLE,
} from './electives.seo';
import { ElectivesService } from './electives.service';
import { Choices, LeftOut } from './electives.types';
import {
  CAMPUSES,
  LEFT_OUT,
  readChoices,
  SORTS,
  TIMES,
} from './engine/choices';
import {
  countOpen,
  electivesAt,
  partsOf,
  thatFit,
  waysBack,
} from './engine/find-electives';
import { KINDS } from './engine/tasks';

@Component({
  selector: 'app-electives',
  standalone: true,
  imports: [DropdownComponent, ElectiveWallComponent, FormsModule],
  templateUrl: './electives.component.html',
  styleUrl: './electives.component.scss',
})
export class ElectivesComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly injector = inject(Injector);
  protected readonly service = inject(ElectivesService);

  protected readonly campuses = CAMPUSES;
  protected readonly times = TIMES;
  protected readonly leftOut = LEFT_OUT;
  protected readonly sorts = SORTS;
  protected readonly levels = ['1', '2', '3'].map((value) => ({
    label: `Level ${value}`,
    value,
  }));

  protected readonly choices = signal(this.choicesInLink());
  protected readonly isNoteOpen = signal(false);

  private readonly here = computed(() => {
    const { campus, when } = this.choices();
    return electivesAt(this.service.units() ?? [], campus, when);
  });
  private readonly found = computed(() => thatFit(this.here(), this.choices()));
  protected readonly count = computed(() => countOpen(this.found()));
  protected readonly parts = computed(() =>
    partsOf(this.found(), this.choices().sort)
  );
  protected readonly kinds = computed(() => {
    const tasks = this.found().flatMap((elective) => elective.tasks);
    return KINDS.filter(({ kind }) => tasks.some((task) => task.kind === kind));
  });
  protected readonly faculties = computed(() =>
    [...new Set(this.here().map(({ faculty }) => faculty))].sort()
  );
  protected readonly waysBack = computed(() =>
    waysBack(this.here(), this.choices())
  );
  protected readonly time = computed(
    () => TIMES.find(({ value }) => value === this.choices().when)?.label
  );

  constructor() {
    this.service.load();

    this.route.queryParamMap
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.choices.set(this.choicesInLink()));

    this.router.events
      .pipe(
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
    const url = `${BASE_URL}/electives`;
    seo.set(
      META_ELECTIVES_TITLE,
      {
        description: META_ELECTIVES_DESCRIPTION,
        'og:title': META_ELECTIVES_TITLE,
        'og:description': META_ELECTIVES_DESCRIPTION,
        'og:url': url,
        'twitter:title': META_ELECTIVES_TITLE,
        'twitter:description': META_ELECTIVES_DESCRIPTION,
      },
      url
    );
    inject(DestroyRef).onDestroy(() => seo.clear());
  }

  protected pick(change: Partial<Choices>) {
    this.choices.update((choices) => ({ ...choices, ...change }));
    const link = this.router.createUrlTree([], {
      relativeTo: this.route,
      queryParams: this.choices(),
    });
    this.location.replaceState(link.toString(), '', this.location.getState());
  }

  protected toggle(kind: LeftOut) {
    const { without } = this.choices();
    this.pick({
      without: without.includes(kind)
        ? without.filter((other) => other !== kind)
        : [...without, kind],
    });
  }

  private choicesInLink(): Choices {
    const lastCampuses: string[] = JSON.parse(
      localStorage.getItem('selectedCampuses') ?? '[]'
    );
    return readChoices(
      this.route.snapshot.queryParamMap,
      lastCampuses,
      new Date()
    );
  }
}
