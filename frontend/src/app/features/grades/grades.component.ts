import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  OnDestroy,
  signal,
  viewChild,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { BASE_URL, META_SITENAME } from '@shared/constants';
import { SeoService } from '@shared/seo.service';
import { BANDS, gpa, SET_FAILS, wam, wamWeight } from './engine/grade-math';
import {
  finalResult,
  isSized,
  MOST_ITEMS,
  parseRecord,
  RecordUnit,
  splitUnits,
  tasksWhatIf,
  wamNeed,
  whatIfResult,
} from './engine/grade-record';
import { GradeStore } from './grade.store';
import { GradeUnitComponent } from './grade-unit/grade-unit.component';
import {
  META_GRADES_DESCRIPTION,
  META_GRADES_KEYWORDS,
  META_GRADES_TITLE,
} from './grades.seo';
import { readNumber } from './read-number';
import {
  FoundUnit,
  UnitSearchComponent,
} from './unit-search/unit-search.component';
import { ChartUnit, WamChartComponent } from './wam-chart/wam-chart.component';

@Component({
  selector: 'app-grades',
  standalone: true,
  imports: [
    DecimalPipe,
    GradeUnitComponent,
    UnitSearchComponent,
    WamChartComponent,
  ],
  templateUrl: './grades.component.html',
  styleUrl: './grades.component.scss',
})
export class GradesComponent implements OnDestroy {
  protected readonly store = inject(GradeStore);
  private readonly seo = inject(SeoService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly score = viewChild.required<ElementRef<HTMLElement>>('score');

  protected readonly record = this.store.record;
  protected readonly openUnit = signal<number | null>(null);
  protected readonly importFailed = signal(false);
  /** The score has scrolled away, so the bar at the bottom shows it. */
  protected readonly scoreHidden = signal(false);
  private observer?: IntersectionObserver;

  private readonly split = computed(() => splitUnits(this.record().units));
  protected readonly scale = computed(() =>
    this.record().malaysia ? 'cgpa' : 'gpa'
  );
  protected readonly wam = computed(() => wam(this.split().done));
  protected readonly gpa = computed(() => gpa(this.split().done, this.scale()));

  private readonly hasWhatIf = computed(() => this.split().guessed.length > 0);
  /** A slider has moved, even if its unit has no result yet. */
  protected readonly hasGuess = computed(() =>
    this.record().units.some(
      (unit) =>
        finalResult(unit) === null &&
        ((unit.guess !== null && !tasksWhatIf(unit)) ||
          unit.tasks.some((task) => task.mark === null && task.guess !== null))
    )
  );
  private readonly imagined = computed(() => {
    const { done, guessed } = this.split();
    return [...done, ...guessed];
  });
  protected readonly whatIfWam = computed(() =>
    this.hasWhatIf() ? wam(this.imagined()) : null
  );
  protected readonly whatIfGpa = computed(() =>
    this.hasWhatIf() ? gpa(this.imagined(), this.scale()) : null
  );

  protected readonly need = computed(() => wamNeed(this.record()));
  protected readonly needAverage = computed(() => {
    const need = this.need();
    return need?.status === 'needed' ? need.average.ceil(1) : null;
  });

  protected readonly chart = computed<ChartUnit[]>(() =>
    this.record()
      .units.map((unit): ChartUnit | null => {
        const final = finalResult(unit);
        if (final === 'uncounted' || !isSized(unit)) return null;
        const result = final ?? whatIfResult(unit);
        return (
          result && {
            id: unit.id,
            code: unit.code,
            ...result,
            weight: wamWeight(unit.level, unit.creditPoints).round(2),
            whatIf: final === null,
          }
        );
      })
      .filter((unit) => unit !== null)
      .reverse()
  );

  protected readonly full = computed(
    () => this.record().units.length >= MOST_ITEMS
  );

  protected readonly readNumber = readNumber;
  protected readonly rules = [
    ...BANDS.map((band, i) => ({
      ...band,
      mark: `${band.from}–${i === 0 ? 100 : BANDS[i - 1].from - 1}`,
    })),
    ...SET_FAILS,
  ];

  constructor() {
    this.seo.set(
      META_GRADES_TITLE,
      {
        description: META_GRADES_DESCRIPTION,
        keywords: META_GRADES_KEYWORDS,
        'og:site_name': META_SITENAME,
        'og:title': META_GRADES_TITLE,
        'og:description': META_GRADES_DESCRIPTION,
        'og:url': BASE_URL + '/grades',
        'og:type': 'website',
      },
      BASE_URL + '/grades'
    );
    afterNextRender(() => {
      // One call can bring several changes, the newest last
      this.observer = new IntersectionObserver((changes) =>
        this.scoreHidden.set(!changes.at(-1)!.isIntersecting)
      );
      this.observer.observe(this.score().nativeElement);
    });
  }

  ngOnDestroy() {
    this.observer?.disconnect();
    this.seo.clear();
  }

  protected add(found: FoundUnit) {
    this.openUnit.set(this.store.addUnit(found));
  }

  protected toggle(unit: RecordUnit, open: boolean) {
    this.openUnit.set(open ? unit.id : null);
  }

  protected setLater(event: Event) {
    this.store.update({ laterUnits: readNumber(event, 0) });
  }

  /** Opens a unit picked in the chart and brings it into view. */
  protected show(id: number) {
    this.openUnit.set(id);
    afterNextRender(
      () =>
        this.host.nativeElement
          .querySelector(`#grade-unit-${id}`)
          ?.scrollIntoView({ block: 'center' }),
      { injector: this.injector }
    );
  }

  protected resetWhatIfs() {
    this.store.replace({
      ...this.record(),
      units: this.record().units.map((unit) => ({
        ...unit,
        guess: null,
        tasks: unit.tasks.map((task) => ({ ...task, guess: null })),
      })),
    });
  }

  protected exportFile() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(this.record(), null, 2)], {
        type: 'application/json',
      })
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = 'monstar-grades.json';
    link.click();
    // Some browsers read the file only after the click has returned
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  protected async importFile(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      this.store.replace(parseRecord(await file.text()));
      this.store.damaged.set(false);
      this.importFailed.set(false);
      this.openUnit.set(null);
    } catch {
      this.importFailed.set(true);
    }
    // So that picking the same file again counts as a change
    input.value = '';
  }
}
