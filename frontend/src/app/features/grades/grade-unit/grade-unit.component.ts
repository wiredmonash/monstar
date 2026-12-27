import { animate, style, transition, trigger } from '@angular/animations';
import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  model,
  output,
  signal,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Fraction } from '../engine/fraction';
import {
  BANDS,
  markRange,
  Need,
  unitProgress,
  wamWeight,
} from '../engine/grade-math';
import {
  aimAt,
  aimedMark,
  canAim,
  finalResult,
  isPassFail,
  isSized,
  MOST_TASKS,
  nextId,
  RecordTask,
  RecordUnit,
  tasksWhatIf,
  UNCOUNTED,
  unitNeeds,
  whatIfResult,
} from '../engine/grade-record';
import { NumberBoxComponent } from '../number-box/number-box.component';
import { placeOf, SCALE_FROM } from '../scale';
import { whatIfTrack } from './what-if-track';

const UNIT_TRACK = whatIfTrack(
  BANDS.filter((band) => band.from > 0)
    .map((band) => band.from)
    .reverse()
);

// Over before the units regroup, which can move the row
const FOLD = '250ms cubic-bezier(0.2, 0, 0, 1)';
const FOLDED = style({
  height: 0,
  marginTop: 0,
  marginBottom: 0,
  paddingTop: 0,
  paddingBottom: 0,
  opacity: 0,
});

/** One unit as a row on the shared scale, and all about it once opened. */
@Component({
  selector: 'app-grade-unit',
  standalone: true,
  imports: [DecimalPipe, NumberBoxComponent, RouterLink],
  templateUrl: './grade-unit.component.html',
  styleUrl: './grade-unit.component.scss',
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
  /** The WAM if every what-if comes true. */
  readonly whatIfWam = input<number | null>(null);
  readonly changed = output<RecordUnit>();
  readonly removed = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** Not at first, so that the page can scroll to all of a new unit. */
  protected readonly folds = signal(false);

  protected readonly uncounted = UNCOUNTED;
  protected readonly unitTrack = UNIT_TRACK;
  protected readonly placeOf = placeOf;

  protected readonly result = computed(() => finalResult(this.unit()));
  protected readonly tasksGuess = computed(() => tasksWhatIf(this.unit()));
  protected readonly whatIf = computed(() => whatIfResult(this.unit()));
  /** What the row shows: the result, or else the what-if. */
  protected readonly shown = computed(() => {
    const result = this.result();
    return result === 'uncounted' ? null : (result ?? this.whatIf());
  });

  /** Set while the student is in the box of the row: what it was for then. */
  protected readonly boxTries = signal<boolean | null>(null);
  /** The box in the row shows a what-if to type over, not the final mark. */
  protected readonly tries = computed(
    () =>
      this.boxTries() ??
      (this.result() === null && this.whatIf() !== null && this.band() !== null)
  );

  /* ------------------------------- The scale ------------------------------ */

  protected readonly range = computed(() => markRange(this.unit().tasks));
  /** Marks the student can drag to, or null when there is nothing to try. */
  protected readonly band = computed(() => {
    const { tasks, guess } = this.unit();
    if (!canAim(this.unit()) || (tasks.length === 0 && guess === null))
      return null;
    const { low, high } = this.range();
    return { low, high, from: Math.min(Math.max(low, SCALE_FROM), high) };
  });
  protected readonly aimed = computed(() => aimedMark(this.unit()));
  /** A unit that counts half has a dot of half the size. */
  protected readonly dot = computed(() => {
    const unit = this.unit();
    const weight = isSized(unit)
      ? wamWeight(unit.level, unit.creditPoints).round(2)
      : 6;
    return Math.min(26, Math.max(10, 17 * Math.sqrt(weight / 6)));
  });

  /* ----------------------------- What to put right ----------------------------- */

  /** What to fill in before the unit can count. */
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

  protected readonly progress = computed(() => unitProgress(this.unit().tasks));
  /** What the weights lack for 100%, or have too much when below zero. */
  protected readonly weightLeft = computed(() => {
    const { tasks, mark, outcome } = this.unit();
    if (tasks.length === 0 || mark !== null || outcome !== null) return 0;
    return Fraction.of(100).minus(this.progress().weights).round(2);
  });
  protected readonly weights = computed(() => this.progress().weights.round(2));
  /** Closed, the row still says why a unit with all its marks does not count. */
  protected readonly stuck = computed(
    () =>
      this.weightLeft() < 0 ||
      (this.weightLeft() > 0 &&
        this.unit().tasks.every((task) => task.mark !== null))
  );

  /* ------------------------------- The needs ------------------------------ */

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
  /** "If you get 70%", or what else the what-ifs come to. */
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

  /** The same answer in the task's own marks, such as 43.1 out of 60. */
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
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    afterNextRender(() => this.folds.set(true));
  }

  /* --------------------------------- Edits -------------------------------- */

  protected set(change: Partial<RecordUnit>) {
    this.changed.emit({ ...this.unit(), ...change });
  }

  protected aim(event: Event) {
    const { valueAsNumber } = event.target as HTMLInputElement;
    this.changed.emit(aimAt(this.unit(), valueAsNumber));
  }

  protected typeInRow(mark: number | null) {
    if (this.tries()) this.changed.emit(aimAt(this.unit(), mark!));
    else this.set({ mark });
  }

  /** The unit when a finger landed on it. */
  private touched?: RecordUnit;

  protected touch() {
    this.touched = this.unit();
  }

  /**
   * That finger scrolls the page. A slider under it has moved to it by then, so
   * this undoes that. Not at once: Firefox moves the slider back itself after
   * this event, which counts as a change too.
   */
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

  /** A mark that was too high may fit the new maximum, or the other way. */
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

  /** A hurdle with no weight is out of 1: met or missed. */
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
    this.set({
      tasks: [
        ...tasks,
        {
          id: nextId(tasks),
          name: '',
          weight: Math.max(0, Math.round(left * 100) / 100),
          mark: null,
          outOf: 100,
          hurdle: null,
          guess: null,
        },
      ],
    });
    // The button may be gone, and the keyboard goes on with the new row
    afterNextRender(
      () => {
        const names =
          this.host.nativeElement.querySelectorAll<HTMLElement>('.task-name');
        names[names.length - 1]?.focus();
      },
      { injector: this.injector }
    );
  }

  protected removeTask(task: RecordTask) {
    this.set({ tasks: this.unit().tasks.filter((old) => old !== task) });
  }

  protected missedHurdle(task: RecordTask): boolean {
    return unitProgress([task]).hurdleMissed;
  }
}
