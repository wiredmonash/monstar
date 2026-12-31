import { DatePipe, formatDate } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { BASE_URL } from '@shared/constants';
import { SeoService } from '@shared/seo.service';
import { hasSkill, noticeboard } from './engine/noticeboard';
import {
  KIND_PAGES,
  META_JOBS_DESCRIPTION,
  META_JOBS_TITLE,
} from './jobs-board.seo';
import { PlaceKind, Skill } from './jobs.types';
import { LAST_CHECKED, PLACES } from './places';

@Component({
  selector: 'app-jobs-board',
  standalone: true,
  imports: [DatePipe, RouterLink],
  templateUrl: './jobs-board.component.html',
  styleUrl: './jobs-board.component.scss',
})
export class JobsBoardComponent {
  private readonly seo = inject(SeoService);
  private readonly params = toSignal(inject(ActivatedRoute).paramMap);
  private readonly today = formatDate(new Date(), 'yyyy-MM-dd', 'en');

  protected readonly pages = KIND_PAGES;
  protected readonly lastChecked = LAST_CHECKED;
  protected readonly skill = signal<Skill | null>(null);

  protected readonly page = computed(() =>
    KIND_PAGES.find(({ kind }) => kind === this.params()?.get('kind'))
  );
  protected readonly intro = computed(
    () => this.page()?.description ?? META_JOBS_DESCRIPTION
  );
  private readonly places = computed(() => {
    const page = this.page();
    return PLACES.filter(({ kind }) => !page || kind === page.kind);
  });
  protected readonly skills = computed(() => {
    const roles = this.places().flatMap((place) => place.roles);
    return [...new Set(roles.map(({ skill }) => skill))].sort();
  });
  protected readonly sections = computed(() =>
    noticeboard(this.places(), this.skill(), this.today)
  );

  constructor() {
    effect(() => {
      const page = this.page();
      const title = page?.title ?? META_JOBS_TITLE;
      const description = this.intro();
      const url = BASE_URL + (page ? `/jobs/${page.kind}` : '/jobs');
      this.seo.set(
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
    inject(DestroyRef).onDestroy(() => this.seo.clear());
  }

  protected count(kind: PlaceKind): number {
    return PLACES.filter(
      (place) => place.kind === kind && hasSkill(place, this.skill())
    ).length;
  }

  protected host(link: string): string {
    return new URL(link).hostname.replace('www.', '');
  }
}
