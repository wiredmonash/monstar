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
import { RouterLink } from '@angular/router';
import { SkeletonModule } from 'primeng/skeleton';
import { BASE_URL, META_SITENAME } from '@shared/constants';
import { SeoService } from '@shared/seo.service';
import { BANDS, gpa, SET_FAILS, wam, wamWeight } from './engine/grade-math';
import { CountedUnit } from './engine/grade-math.types';
import {
  finalResult,
  MOST_UNITS,
  parseRecord,
  splitUnits,
  tasksWhatIf,
  unitsNow,
  wamNeed,
  whatIfResult,
} from './engine/grade-record';
import { RecordUnit } from './engine/grade-record.types';
import { GradeUnitComponent } from './grade-unit/grade-unit.component';
import {
  META_GRADES_DESCRIPTION,
  META_GRADES_KEYWORDS,
  META_GRADES_TITLE,
} from './grades.seo';
import { GradesService } from './grades.service';
import { NumberBoxComponent } from './number-box/number-box.component';
import { dotRows, dotSize, placeOf, SCALE_BANDS } from './scale.helper';
import {
  FoundUnit,
  UnitSearchComponent,
} from './unit-search/unit-search.component';

type Group = 'now' | 'done' | 'half' | 'none';

const REGROUP_AFTER = 300;

function groupOf(unit: RecordUnit): Group {
  const result = finalResult(unit);
  if (result === null) return 'now';
  if (result === 'uncounted') return 'none';
  return unit.level === 1 ? 'half' : 'done';
}

function markOf(unit: RecordUnit): number {
  const result = finalResult(unit);
  return result === null || result === 'uncounted' ? 0 : result.mark;
}

@Component({
  selector: 'app-grades',
  standalone: true,
  imports: [
    DecimalPipe,
    GradeUnitComponent,
    NumberBoxComponent,
    RouterLink,
    SkeletonModule,
    UnitSearchComponent,
  ],
  templateUrl: './grades.component.html',
  styleUrl: './grades.component.scss',
})
export class GradesComponent implements OnDestroy {
  protected readonly store = inject(GradesService);
  protected readonly save = this.store.save;
  private readonly seo = inject(SeoService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly score = viewChild.required<ElementRef<HTMLElement>>('score');

  protected readonly returnHere = { returnTo: '/grades' };
  protected readonly record = this.store.record;
  protected readonly openUnit = signal<string | null>(null);
  protected readonly importFailed = signal(false);
  protected readonly clearing = signal(false);
  protected readonly repeated = signal<FoundUnit | null>(null);
  protected readonly scoreHidden = signal(false);
  private observer?: IntersectionObserver;

  protected readonly split = computed(() => splitUnits(this.record().units));
  protected readonly scale = computed(() =>
    this.record().malaysia ? 'cgpa' : 'gpa'
  );
  protected readonly wam = computed(() => wam(this.split().done));
  protected readonly gpa = computed(() => gpa(this.split().done, this.scale()));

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
    return guessed.length > 0 ? [...done, ...guessed] : [];
  });
  protected readonly whatIfWam = computed(() => wam(this.imagined()));
  protected readonly whatIfGpa = computed(() =>
    gpa(this.imagined(), this.scale())
  );

  protected readonly unitsNow = computed(() => unitsNow(this.record().units));
  protected readonly unitsLeft = computed(
    () => this.unitsNow() + this.record().laterUnits
  );
  protected readonly need = computed(() => wamNeed(this.record()));
  protected readonly needAverage = computed(() => {
    const need = this.need();
    return need?.status === 'needed' ? need.average.ceil(1) : null;
  });

  protected readonly placeOf = placeOf;
  private readonly held = signal<ReadonlyMap<string, RecordUnit>>(new Map());
  private regrouping?: ReturnType<typeof setTimeout>;
  private scrolling?: ReturnType<typeof setTimeout>;

  protected readonly groups = computed(() => {
    const held = this.held();
    const placed = (unit: RecordUnit) => held.get(unit.id) ?? unit;
    const of = (group: Group) =>
      this.record().units.filter((unit) => groupOf(placed(unit)) === group);
    const bestFirst = (group: Group) =>
      of(group).sort((a, b) => markOf(placed(b)) - markOf(placed(a)));
    return [
      { id: 'now', title: 'This semester', units: of('now') },
      { id: 'done', title: 'Finished', units: bestFirst('done') },
      { id: 'half', title: 'Finished, level 1', units: bestFirst('half') },
      { id: 'none', title: 'Not counted', units: of('none') },
    ].filter(({ units }) => units.length > 0);
  });
  protected readonly canDrag = computed(() =>
    this.record().units.some(
      (unit) =>
        finalResult(unit) === null &&
        (unit.tasks.length > 0 || whatIfResult(unit))
    )
  );
  protected readonly dots = computed(() => {
    const { done, guessed } = this.split();
    const dot = (unit: CountedUnit, guess: boolean) => ({
      ...unit.result,
      guess,
      size: dotSize(wamWeight(unit.level, unit.creditPoints).round(2)),
    });
    return dotRows([
      ...done.map((unit) => dot(unit, false)),
      ...guessed.map((unit) => dot(unit, true)),
    ]);
  });
  protected readonly full = computed(
    () => this.record().units.length >= MOST_UNITS
  );

  protected readonly bands = SCALE_BANDS;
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
      this.observer = new IntersectionObserver((changes) =>
        this.scoreHidden.set(!changes.at(-1)!.isIntersecting)
      );
      this.observer.observe(this.score().nativeElement);
    });
  }

  ngOnDestroy() {
    this.observer?.disconnect();
    clearTimeout(this.regrouping);
    clearTimeout(this.scrolling);
    this.seo.clear();
  }

  protected add(found: FoundUnit) {
    const { units } = this.record();
    this.repeated.set(
      units.some(({ code }) => code === found.code) ? found : null
    );
    if (!this.repeated()) this.addAnyway(found);
  }

  protected addAnyway(found: FoundUnit) {
    this.repeated.set(null);
    this.show(this.store.addUnit(found));
  }

  protected showRepeated({ code }: FoundUnit) {
    this.repeated.set(null);
    const unit = this.record().units.find((other) => other.code === code);
    if (unit) this.show(unit.id, REGROUP_AFTER);
  }

  protected toggle(unit: RecordUnit, open: boolean) {
    if (open && this.openUnit() !== null) this.holdStill(unit.id);
    this.openUnit.set(open ? unit.id : null);
  }

  private holdStill(id: string) {
    const row = this.host.nativeElement.querySelector(`#grade-unit-${id}`)!;
    const { top } = row.getBoundingClientRect();
    const end = performance.now() + REGROUP_AFTER;
    const hold = () => {
      const moved = row.getBoundingClientRect().top - top;
      window.scrollBy({ top: moved, behavior: 'instant' });
      if (performance.now() < end) requestAnimationFrame(hold);
    };
    afterNextRender(hold, { injector: this.injector });
  }

  protected hold(unit: RecordUnit) {
    if (!this.held().has(unit.id))
      this.held.update((held) => new Map(held).set(unit.id, unit));
    this.regroupSoon();
  }

  protected regroupSoon() {
    clearTimeout(this.regrouping);
    this.regrouping = setTimeout(() => {
      const focused = document.activeElement?.closest('app-grade-unit article');
      const stays = ([id]: [string, RecordUnit]) =>
        focused?.id === `grade-unit-${id}` ||
        this.host.nativeElement.querySelector(
          `#grade-unit-${id} [aria-invalid]`
        );
      this.held.update((held) => new Map([...held].filter(stays)));
    }, REGROUP_AFTER);
  }

  protected setLeft(units: number) {
    this.store.update({ laterUnits: units - this.unitsNow() });
  }

  private show(id: string, after = 0) {
    this.openUnit.set(id);
    afterNextRender(
      () => {
        const unit = this.host.nativeElement.querySelector(`#grade-unit-${id}`);
        unit
          ?.querySelector<HTMLElement>('.summary')
          ?.focus({ preventScroll: true });
        clearTimeout(this.scrolling);
        this.scrolling = setTimeout(
          () => unit?.scrollIntoView({ block: 'start' }),
          after
        );
      },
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

  protected clear() {
    this.store.clear();
    this.clearing.set(false);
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
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  protected async importFile(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      this.store.replace(parseRecord(await file.text()));
      this.importFailed.set(false);
      this.openUnit.set(null);
    } catch {
      this.importFailed.set(true);
    }
    input.value = '';
  }
}
