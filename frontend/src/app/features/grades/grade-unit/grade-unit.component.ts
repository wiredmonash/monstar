import { animate, style, transition, trigger } from '@angular/animations';
import {
  afterNextRender,
  ApplicationRef,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  model,
  output,
  signal,
} from '@angular/core';
import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Fraction } from '../engine/fraction';
import {
  BANDS,
  markRange,
  unitProgress,
  wamWeight,
} from '../engine/grade-math';
import { Need } from '../engine/grade-math.types';
import {
  aimAt,
  aimedMark,
  canAim,
  finalResult,
  isPassFail,
  isSized,
  MOST_TASKS,
  nextId,
  tasksWhatIf,
  UNCOUNTED,
  unitNeeds,
  whatIfResult,
} from '../engine/grade-record';
import { RecordTask, RecordUnit } from '../engine/grade-record.types';
import { NumberBoxComponent } from '../number-box/number-box.component';
import { dotSize, placeOf, SCALE_BANDS, SCALE_FROM } from '../scale.helper';

const COLOURS = ['n', 'p', 'c', 'd', 'hd'];

function whatIfTrack(starts: number[]): string {
  const at = (percent: number) =>
    `calc(var(--thumb) / 2 + (100% - var(--thumb)) * ${Math.min(percent, 100) / 100})`;
  const stops = COLOURS.map((colour, i) => {
    const from = i === 0 ? '0%' : at(starts[i - 1]);
    const to = i < starts.length ? at(starts[i]) : '100%';
    return `var(--grade-${colour}) ${from} ${to}`;
  });
  return `linear-gradient(to right, ${stops.join(', ')})`;
}

const UNIT_TRACK = whatIfTrack(
  BANDS.filter((band) => band.from > 0)
    .map((band) => band.from)
    .reverse()
);

const FOLD = '250ms cubic-bezier(0.2, 0, 0, 1)';
const FOLDED = style({
  height: 0,
  marginTop: 0,
  marginBottom: 0,
  paddingTop: 0,
  paddingBottom: 0,
  opacity: 0,
});

@Component({
  selector: 'app-grade-unit',
  standalone: true,
  imports: [DecimalPipe, NgTemplateOutlet, NumberBoxComponent, RouterLink],
  templateUrl: './grade-unit.component.html',
  styleUrls: ['./grade-unit.component.scss', './grade-unit.phone.scss'],
  animations: [
    trigger('fold', [
      transition(':enter', [FOLDED, animate(FOLD)]),
      transition(':leave', animate(FOLD, FOLDED)),
    ]),
  ],
})
export class GradeUnitComponent {
  readonly unit = input.required<RecordUnit>();
  readonly open = model(false);
  readonly whatIfWam = input<number | null>(null);
  readonly changed = output<RecordUnit>();
  readonly removed = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly app = inject(ApplicationRef);

  protected readonly folds = signal(false);
  protected readonly editing = signal<number | null>(null);
  protected readonly more = signal(false);

  protected readonly uncounted = UNCOUNTED;
  protected readonly unitTrack = UNIT_TRACK;
  protected readonly placeOf = placeOf;
  protected readonly bands = SCALE_BANDS;

  protected readonly result = computed(() => finalResult(this.unit()));
  protected readonly tasksGuess = computed(() => tasksWhatIf(this.unit()));
  protected readonly whatIf = computed(() => whatIfResult(this.unit()));
  protected readonly shown = computed(() => {
    const result = this.result();
    return result === 'uncounted' ? null : (result ?? this.whatIf());
  });

  protected readonly boxTries = signal<boolean | null>(null);
  protected readonly tries = computed(
    () =>
      this.boxTries() ??
      (this.result() === null && this.whatIf() !== null && this.band() !== null)
  );

  protected readonly range = computed(() => markRange(this.unit().tasks));
  protected readonly band = computed(() => {
    const { tasks, guess } = this.unit();
    if (!canAim(this.unit()) || (tasks.length === 0 && guess === null))
      return null;
    const { low, high } = this.range();
    return { low, high, from: Math.min(Math.max(low, SCALE_FROM), high) };
  });
  protected readonly finish = computed(() =>
    this.unit().tasks.length > 0 ? this.band() : null
  );
  protected readonly blank = computed(
    () =>
      this.shown() === null &&
      this.unit().outcome === null &&
      this.boxTries() === null &&
      (!this.open() || this.unit().tasks.length > 0)
  );
  protected readonly aimed = computed(() => aimedMark(this.unit()));
  protected readonly dot = computed(() => {
    const unit = this.unit();
    const weight = isSized(unit)
      ? wamWeight(unit.level, unit.creditPoints).round(2)
      : 6;
    return dotSize(weight);
  });

  protected readonly missing = computed(() => {
    const { level, creditPoints } = this.unit();
    if (this.result() === 'uncounted') return '';
    return [
      level === null ? 'level' : '',
      creditPoints === null ? 'credit points' : '',
    ]
      .filter(Boolean)
      .join(' and ');
  });
  protected readonly showsSettings = computed(() => {
    const { mark, outcome } = this.unit();
    return mark !== null || outcome !== null || this.missing() !== '';
  });

  protected readonly progress = computed(() => unitProgress(this.unit().tasks));
  protected readonly weightLeft = computed(() => {
    const { tasks, mark, outcome } = this.unit();
    if (tasks.length === 0 || mark !== null || outcome !== null) return 0;
    return Fraction.of(100).minus(this.progress().weights).round(2);
  });
  protected readonly weights = computed(() => this.progress().weights.round(2));
  protected readonly stuck = computed(
    () =>
      this.weightLeft() < 0 ||
      (this.weightLeft() > 0 &&
        this.unit().tasks.every((task) => task.mark !== null))
  );

  protected readonly needs = computed(() =>
    this.result() === null ? unitNeeds(this.unit().tasks) : null
  );
  protected readonly best = computed(() => {
    const missed = this.needs()?.rows.find(
      (row) => row.need.status === 'impossible'
    );
    return missed?.need.status === 'impossible' ? missed.need.best : null;
  });
  protected readonly toTry = computed(() =>
    this.unit().tasks.filter((task) => task.mark === null && !isPassFail(task))
  );
  protected readonly condition = computed(() => {
    const guesses = new Set(this.toTry().map((task) => task.guess));
    const [guess] = guesses;
    if (guesses.size !== 1 || !this.tasksGuess()) return null;
    return {
      verb: this.toTry().length === 1 ? 'get' : 'average',
      guess,
    };
  });

  protected readonly isPassFail = isPassFail;

  protected needPercent(need: Need): number | null {
    return need.status === 'needed' ? need.average.ceil(1) : null;
  }

  protected needMarks(need: Need, task: RecordTask | null): string | null {
    if (need.status !== 'needed' || !task || task.outOf === 100) return null;
    const marks = need.average
      .times(Fraction.of(task.outOf))
      .over(Fraction.of(100));
    return `${marks.ceil(1)}/${task.outOf}`;
  }

  protected track(task: RecordTask): string | null {
    const needs = this.needs();
    if (!needs || needs.task !== task) return null;
    return whatIfTrack(
      needs.rows
        .map(({ need }) =>
          need.status === 'needed'
            ? need.average.ceil(1)
            : need.status === 'certain'
              ? 0
              : Infinity
        )
        .reverse()
    );
  }

  protected readonly article = (grade: string) =>
    /^[HN]/.test(grade) ? 'an' : 'a';

  constructor() {
    effect(
      () => {
        if (this.open()) return;
        this.editing.set(null);
        this.more.set(false);
      },
      { allowSignalWrites: true }
    );
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    afterNextRender(() => this.folds.set(true));
  }

  protected set(change: Partial<RecordUnit>) {
    this.holdStill(this.host.nativeElement.querySelector('.editing'), () =>
      this.changed.emit({ ...this.unit(), ...change })
    );
  }

  private holdStill(row: Element | null, change: () => void) {
    const top = row?.getBoundingClientRect().top ?? 0;
    change();
    this.app.tick();
    const moved = row?.isConnected ? row.getBoundingClientRect().top - top : 0;
    if (moved) window.scrollBy({ top: moved, behavior: 'instant' });
  }

  protected aim(event: Event) {
    const { valueAsNumber } = event.target as HTMLInputElement;
    this.changed.emit(aimAt(this.unit(), valueAsNumber));
  }

  protected typeInRow(mark: number | null) {
    if (this.tries()) this.changed.emit(aimAt(this.unit(), mark!));
    else this.set({ mark });
  }

  private touched?: RecordUnit;

  protected touch() {
    this.touched = this.unit();
  }

  protected scroll() {
    const { touched } = this;
    setTimeout(() => {
      if (touched && touched !== this.unit()) this.changed.emit(touched);
    });
  }

  protected setOutcome(event: Event) {
    const { value } = event.target as HTMLSelectElement;
    this.set({ outcome: (value || null) as RecordUnit['outcome'] });
  }

  protected setTask(task: RecordTask, change: Partial<RecordTask>) {
    this.set({
      tasks: this.unit().tasks.map((old) =>
        old === task ? { ...old, ...change } : old
      ),
    });
  }

  protected tryTask(task: RecordTask, event: Event) {
    const { valueAsNumber } = event.target as HTMLInputElement;
    this.setTask(task, { guess: valueAsNumber });
  }

  protected setWeight(task: RecordTask, weight: number) {
    const change = { ...task, weight };
    if (isPassFail(change) === isPassFail(task)) {
      this.setTask(task, { weight });
    } else {
      this.setTask(task, { weight, ...this.hurdleScale(weight) });
    }
  }

  protected setOutOf(task: RecordTask, outOf: number, box: NumberBoxComponent) {
    this.setTask(task, { outOf, mark: box.typed(outOf) });
  }

  protected toggleHurdle(task: RecordTask) {
    if (task.hurdle !== null) {
      this.setTask(task, {
        hurdle: null,
        ...(task.weight === 0 && { outOf: 100, mark: null }),
      });
    } else if (task.weight === 0) {
      this.setTask(task, this.hurdleScale(0));
    } else {
      this.setTask(task, { hurdle: 50 });
    }
  }

  private hurdleScale(weight: number): Partial<RecordTask> {
    return weight === 0
      ? { hurdle: 100, outOf: 1, mark: null, guess: null }
      : { hurdle: 50, outOf: 100, mark: null };
  }

  protected setMet(task: RecordTask, event: Event) {
    const { value } = event.target as HTMLSelectElement;
    this.setTask(task, { mark: value === '' ? null : Number(value) });
  }

  protected addTask() {
    const { tasks } = this.unit();
    if (tasks.length >= MOST_TASKS) return;
    this.open.set(true);
    const left = 100 - this.weights();
    const id = nextId(tasks);
    this.editing.set(id);
    this.set({
      tasks: [
        ...tasks,
        {
          id,
          name: '',
          weight: Math.max(0, Math.round(left * 100) / 100),
          mark: null,
          outOf: 100,
          hurdle: null,
          guess: null,
        },
      ],
    });
    const names =
      this.host.nativeElement.querySelectorAll<HTMLElement>('.task-name');
    names[names.length - 1]?.focus();
  }

  protected edit(row: HTMLElement, id: number | null) {
    this.app.tick();
    const slip = this.host.nativeElement.querySelector<HTMLElement>(
      '.editing [aria-invalid]'
    );
    this.holdStill(row, () => {
      if (!slip) this.editing.set(id);
    });
    const target = id === null ? '.sum' : '.score input, .met';
    (slip ?? row.querySelector<HTMLElement>(target))?.focus();
  }

  protected removeTask(task: RecordTask) {
    this.set({ tasks: this.unit().tasks.filter((old) => old !== task) });
  }

  protected missedHurdle(task: RecordTask): boolean {
    return unitProgress([task]).hurdleMissed;
  }
}
