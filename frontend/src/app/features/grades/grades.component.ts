import {
  afterNextRender,
  Component,
  computed,
  DoCheck,
  ElementRef,
  inject,
  Injector,
  OnDestroy,
  signal,
  viewChild,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { SkeletonModule } from 'primeng/skeleton';
import { isStudent } from '@features/users/student.helper';
import { UserService } from '@features/users/user.service';
import { catchError, delay, filter, first, of, takeUntil } from 'rxjs';
import { BASE_URL, META_SITENAME } from '@shared/constants';
import { SeoService } from '@shared/seo.service';
import { CountingNumberComponent } from './counting-number/counting-number.component';
import {
  BANDS,
  gpa,
  isOpen,
  SET_FAILS,
  wam,
  wamWeight,
} from './engine/grade-math';
import {
  EMPTY_RECORD,
  finalResult,
  isOnlyReviewed,
  MOST_UNITS,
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
import { Group } from './grades.types';
import { holdStill, isFolding } from './hold-still.helper';
import { NumberBoxComponent } from './number-box/number-box.component';
import { ReviewedUnitsService } from './reviewed-units.service';
import { dotRows, dotSize, placeOf, SCALE_BANDS } from './scale.helper';
import { StartCardComponent } from './start-card/start-card.component';
import { UnitSearchComponent } from './unit-search/unit-search.component';
import { FoundUnit } from './unit-search/unit-search.types';

const REGROUP_AFTER = 300;
const REVIEWS_WAIT = 3000;
const LEAST_SEEN = 60;

function groupOf(unit: RecordUnit): Group {
  const result = finalResult(unit);
  if (result === null) return isOnlyReviewed(unit) ? 'reviewed' : 'now';
  if (result === 'uncounted') return 'none';
  return unit.level === 1 ? 'half' : 'done';
}

function markOf(unit: RecordUnit): number {
  const result = finalResult(unit);
  return result === null || result === 'uncounted' ? 0 : result.mark;
}

function isOutOfSight(element?: Element | null) {
  if (!element) return true;
  const { top, bottom } = element.getBoundingClientRect();
  return bottom < LEAST_SEEN || top > window.innerHeight - LEAST_SEEN;
}

@Component({
  selector: 'app-grades',
  standalone: true,
  imports: [
    CountingNumberComponent,
    DecimalPipe,
    GradeUnitComponent,
    NumberBoxComponent,
    RouterLink,
    SkeletonModule,
    StartCardComponent,
    UnitSearchComponent,
  ],
  templateUrl: './grades.component.html',
  styleUrl: './grades.component.scss',
  host: {
    '[class.sliding]': 'sliding()',
    '(pointerdown)': 'press($event)',
    '(pointerup)': 'sliding.set(false)',
    '(pointercancel)': 'sliding.set(false)',
  },
})
export class GradesComponent implements DoCheck, OnDestroy {
  protected readonly store = inject(GradesService);
  protected readonly save = this.store.save;
  private readonly seo = inject(SeoService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly score = viewChild.required<ElementRef<HTMLElement>>('score');
  private readonly card = viewChild.required<ElementRef<HTMLElement>>('card');
  private drawn?: RecordUnit[];
  private growing?: Animation;

  protected readonly returnHere = { returnTo: '/grades' };
  private readonly reviewed = toSignal(
    inject(ReviewedUnitsService).units$.pipe(
      takeUntil(
        toObservable(this.save.status).pipe(
          filter((status) => status !== 'checking'),
          delay(REVIEWS_WAIT)
        )
      ),
      first(Boolean, []),
      catchError(() => of<RecordUnit[]>([]))
    )
  );
  protected readonly loading = computed(
    () =>
      this.save.status() === 'checking' ||
      (this.save.ready() && !this.reviewed())
  );
  protected readonly ready = computed(
    () => this.save.ready() && !this.loading()
  );
  protected readonly record = computed(() =>
    this.loading() ? EMPTY_RECORD : this.store.record()
  );
  protected readonly listed = computed(() => {
    const { units, removed } = this.record();
    const known = [...removed, ...units.map(({ code }) => code)];
    const waiting = this.ready() ? (this.reviewed() ?? []) : [];
    return [...waiting.filter(({ code }) => !known.includes(code)), ...units];
  });
  protected readonly openUnit = signal<string | null>(null);
  protected readonly clearing = signal(false);
  protected readonly repeated = signal<FoundUnit | null>(null);
  protected readonly added = signal<string | null>(null);
  protected readonly search = viewChild(UnitSearchComponent);
  protected readonly scoreHidden = signal(false);
  protected readonly sliding = signal(false);
  protected readonly opened = signal(false);
  private observer?: IntersectionObserver;

  protected readonly split = computed(() => splitUnits(this.record().units));
  protected readonly scale = computed(() =>
    this.record().malaysia ? 'cgpa' : 'gpa'
  );
  private readonly user = toSignal(inject(UserService).currentUser$);
  protected readonly profileToRate = computed(() => {
    const user = this.user();
    return user && isStudent(user) && this.split().done.length > 0
      ? `/user/${user.username}`
      : null;
  });
  protected readonly wam = computed(() => wam(this.split().done));
  protected readonly gpa = computed(() => gpa(this.split().done, this.scale()));

  protected readonly hasGuess = computed(() =>
    this.record().units.some(
      (unit) =>
        finalResult(unit) === null &&
        ((unit.guess !== null && !tasksWhatIf(unit)) ||
          unit.tasks.some((task) => isOpen(task) && task.guess !== null))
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
      this.listed().filter((unit) => groupOf(placed(unit)) === group);
    const bestFirst = (group: Group) =>
      of(group).sort((a, b) => markOf(placed(b)) - markOf(placed(a)));
    return [
      { id: 'now', title: 'This semester', units: of('now') },
      {
        id: 'reviewed',
        title: 'Reviewed, no mark yet',
        units: of('reviewed').sort((a, b) =>
          (a.code[3] + a.code).localeCompare(b.code[3] + b.code)
        ),
      },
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
    const dots = [...done, ...guessed]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((unit) => ({
        ...unit.result,
        id: unit.id,
        guess: guessed.includes(unit),
        size: dotSize(wamWeight(unit.level, unit.creditPoints).round(2)),
      }));
    const rows = dotRows(dots);
    return dots.map((dot) => ({ ...dot, row: rows.get(dot) ?? 0 }));
  });
  protected readonly dotLevels = computed(
    () => Math.max(...this.dots().map(({ row }) => row)) + 1
  );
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
      this.opened.set(true);
      this.observer = new IntersectionObserver((changes) =>
        this.scoreHidden.set(changes.at(-1)?.isIntersecting === false)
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

  ngDoCheck() {
    const { drawn } = this;
    const listed = (this.drawn = this.listed());
    if (listed === drawn || this.sliding()) return;
    if (drawn?.length && listed.length === 0)
      window.scrollTo({ top: 0, behavior: 'instant' });
    const start = this.host.nativeElement.querySelector('app-start-card');
    if (!start && listed.length !== drawn?.length) return;
    const { top, height } = (
      start ?? this.card().nativeElement
    ).getBoundingClientRect();
    afterNextRender(() => this.growFrom(height, start && top), {
      injector: this.injector,
    });
  }

  protected press({ target }: Event) {
    this.sliding.set(
      target instanceof HTMLInputElement && target.type === 'range'
    );
  }

  private growFrom(before: number, startTop: number | null) {
    const card = this.card().nativeElement;
    this.growing?.cancel();
    const { top, height, bottom } = card.getBoundingClientRect();
    if (height === before || bottom <= 0) return;
    this.growing = this.animate(card, {
      height: [`${before}px`, `${height}px`],
      marginTop: [`${(startTop ?? top) - top}px`, '0px'],
    });
  }

  private animate(
    element: Element,
    frames: PropertyIndexedKeyframes,
    fill?: FillMode
  ) {
    const style = getComputedStyle(element);
    return element.animate(frames, {
      duration: 1000 * parseFloat(style.getPropertyValue('--t')),
      easing: style.getPropertyValue('--ease'),
      fill,
    });
  }

  protected remove(unit: RecordUnit) {
    const row = this.rowOf(unit.id)?.parentElement;
    if (!row) return;
    row.inert = true;
    row.style.overflowY = 'clip';
    this.animate(
      row,
      { height: [`${row.offsetHeight}px`, '0px'], opacity: [1, 0] },
      'forwards'
    ).onfinish = () => this.store.removeUnit(unit);
  }

  protected add(found: FoundUnit) {
    this.repeated.set(
      this.listed().some(({ code }) => code === found.code) ? found : null
    );
    if (!this.repeated()) this.addAnyway(found);
  }

  protected addAnyway(found: FoundUnit) {
    this.repeated.set(null);
    const id = this.store.addUnit(found);
    this.added.set(id);
    this.show(id);
  }

  protected showRepeated({ code }: FoundUnit) {
    this.repeated.set(null);
    const unit = this.listed().find((other) => other.code === code);
    if (unit) this.show(unit.id, REGROUP_AFTER);
  }

  protected hold(unit: RecordUnit) {
    if (!this.held().has(unit.id))
      this.held.update((held) => new Map(held).set(unit.id, unit));
    this.regroupSoon();
  }

  protected regroupSoon() {
    clearTimeout(this.regrouping);
    this.regrouping = setTimeout(() => {
      if (isFolding()) return this.regroupSoon();
      const active = document.activeElement ?? document.body;
      const row =
        active === document.body
          ? this.rowOf(this.openUnit())
          : active.closest('app-grade-unit article');
      const stays = ([id]: [string, RecordUnit]) =>
        row?.id === `grade-unit-${id}`;
      this.held.update((held) => new Map([...held].filter(stays)));
      afterNextRender(holdStill(row), { injector: this.injector });
    }, REGROUP_AFTER);
  }

  protected setLeft(units: number) {
    this.store.update({ laterUnits: units - this.unitsNow() });
  }

  private rowOf(id: string | null) {
    return this.host.nativeElement.querySelector(`#grade-unit-${id}`);
  }

  private show(id: string, after = 0) {
    this.openUnit.set(id);
    afterNextRender(
      () => {
        const unit = this.rowOf(id);
        unit
          ?.querySelector<HTMLElement>('.summary')
          ?.focus({ preventScroll: true });
        this.scrollTo(unit, after);
      },
      { injector: this.injector }
    );
  }

  private scrollTo(unit: Element | null, after: number, needed = () => true) {
    const scroll = (still = false) => {
      if (!unit?.isConnected) return;
      const growing = this.growing?.playState === 'running';
      if (!still || growing) requestAnimationFrame(() => scroll(!growing));
      else if (needed()) unit.scrollIntoView({ block: 'start' });
    };
    clearTimeout(this.scrolling);
    this.scrolling = setTimeout(scroll, after);
  }

  protected askToClear(asking: boolean) {
    this.clearing.set(asking);
    this.focusOn(asking ? '.keep' : '.clear');
  }

  protected clear() {
    this.store.clear();
    this.clearing.set(false);
    this.focusOn('.undo button');
  }

  protected undo(tapped: boolean) {
    const before = this.listed();
    this.store.undo();
    const back = this.listed().filter((unit) => !before.includes(unit));
    if (back.length === 0) return;
    const seen = back.some(({ id }) => !isOutOfSight(this.rowOf(id)));
    afterNextRender(
      () => {
        const unit = this.rowOf(back[0].id);
        const row = unit?.querySelector<HTMLElement>('.summary');
        row?.focus({ preventScroll: true });
        if (!tapped)
          row?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
        else if (back.length === 1 && !seen)
          this.scrollTo(unit, REGROUP_AFTER, () => isOutOfSight(row));
      },
      { injector: this.injector }
    );
  }

  private focusOn(selector: string) {
    afterNextRender(
      () =>
        this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(),
      { injector: this.injector }
    );
  }
}
