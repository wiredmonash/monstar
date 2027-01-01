import { animate, style, transition, trigger } from '@angular/animations';
import {
  afterNextRender,
  ApplicationRef,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { CountingNumberComponent } from '../counting-number/counting-number.component';
import { Fraction } from '../engine/fraction';
import {
  averageOf,
  BANDS,
  isOpen,
  markRange,
  missedHurdle,
  passedHurdle,
  resultFromTasks,
  SET_FAILS,
  unitProgress,
  wamWeight,
} from '../engine/grade-math';
import { Need } from '../engine/grade-math.types';
import {
  aimAt,
  aimedMark,
  canAim,
  canTry,
  finalResult,
  isOnlyReviewed,
  isSized,
  MOST_MARKS,
  MOST_TASKS,
  nextId,
  UNCOUNTED,
  unitNeeds,
  whatIfResult,
} from '../engine/grade-record';
import { RecordTask, RecordUnit } from '../engine/grade-record.types';
import { HandbookTasksService } from '../handbook-tasks.service';
import { holdStill } from '../hold-still.helper';
import { NumberBoxComponent } from '../number-box/number-box.component';
import { dotSize, placeOf, SCALE_FROM } from '../scale.helper';

function whatIfTrack(starts: number[]): Record<string, number> {
  const names = ['--from-p', '--from-c', '--from-d', '--from-hd'];
  return Object.fromEntries(
    names.map((name, i) => [name, Math.min(starts[i], 200) / 100])
  );
}

const UNIT_TRACK = whatIfTrack(
  BANDS.filter((band) => band.from > 0)
    .map((band) => band.from)
    .reverse()
);

const OUTCOMES = [
  ...SET_FAILS.map(({ grade }) => grade),
  ...UNCOUNTED.map(({ value }) => value),
];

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
  imports: [CountingNumberComponent, NumberBoxComponent, RouterLink],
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
  readonly changed = output<RecordUnit>();
  readonly removed = output<void>();
  readonly taskRemoved = output<RecordTask>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly app = inject(ApplicationRef);
  private readonly handbook = inject(HandbookTasksService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly editor = viewChild<ElementRef<HTMLElement>>('editor');

  protected readonly folds = signal(false);
  protected readonly editing = signal<number | null>(null);
  protected readonly more = signal(false);
  protected readonly released = signal(false);
  protected readonly filling = signal(false);

  protected readonly uncounted = UNCOUNTED;
  protected readonly unitTrack = UNIT_TRACK;
  protected readonly placeOf = placeOf;
  protected readonly mostMarks = MOST_MARKS;
  protected readonly averageOf = averageOf;
  protected readonly missedHurdle = missedHurdle;
  protected readonly passedHurdle = passedHurdle;
  protected readonly isOpen = isOpen;
  protected readonly canTry = canTry;

  protected readonly result = computed(() => finalResult(this.unit()));
  protected readonly whatIf = computed(() => whatIfResult(this.unit()));
  protected readonly shown = computed(() => {
    const result = this.result();
    return result === 'uncounted' ? null : (result ?? this.whatIf());
  });
  protected readonly valueText = computed(() => {
    const shown = this.shown();
    return shown ? `${shown.mark}, ${shown.grade}` : 'Not set';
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
  protected readonly started = computed(() => {
    const { tasks, handbookYear } = this.unit();
    return tasks.some(
      ({ marks }) => !handbookYear || marks.some((mark) => mark !== null)
    );
  });
  protected readonly finish = computed(() =>
    this.started() ? this.band() : null
  );
  protected readonly blank = computed(
    () =>
      this.shown() === null &&
      this.unit().outcome === null &&
      this.boxTries() === null &&
      !isOnlyReviewed(this.unit()) &&
      (!this.open() || this.started())
  );
  protected readonly aimed = computed(() => aimedMark(this.unit()));
  protected readonly at = computed(() => {
    const band = this.band();
    if (!band) return this.shown()?.mark ?? null;
    return this.aimed() ?? (band.from + band.high) / 2;
  });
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
    return (
      mark !== null ||
      outcome !== null ||
      isOnlyReviewed(this.unit()) ||
      this.missing() !== ''
    );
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
      (this.weightLeft() > 0 && !this.unit().tasks.some(isOpen))
  );

  protected readonly needs = computed(() => unitNeeds(this.unit().tasks));
  protected readonly heading = computed(() => {
    const result = this.result();
    if (result === null || result === 'uncounted') {
      return { title: 'What you need', line: this.needed() };
    }
    const { mark, grade } = result;
    const unsure = this.unit().tasks.some(
      (task) =>
        task.hurdle !== null && !passedHurdle(task) && !missedHurdle(task)
    );
    const line = unsure ? 'if you passed the hurdle' : 'all marks are in';
    return {
      title: `You finish on ${mark}, ${this.article(grade)} ${grade}`,
      line: grade === 'NH' ? 'because of a missed hurdle' : line,
    };
  });

  private needed(): string {
    const needs = this.needs();
    const left = this.weightLeft();
    if (!needs)
      return `Weights add up to ${this.weights()}%: take ${-left}% off`;
    if (this.progress().hurdleMissed) {
      return `Hurdle missed: ${this.range().high} at most`;
    }
    const { task, hurdles, guessed } = needs;
    const pass =
      hurdles.length > 1 ? `pass ${hurdles.length} hurdles` : 'pass the hurdle';
    let rest = 'on average for the rest';
    if (task) {
      rest = `on ${averageOf(task) ? 'the rest of ' : ''}${this.nameOf(task)}`;
    } else if (!this.unit().tasks.some(canTry)) {
      if (left === 0) return `just to ${pass}`;
      rest = `on average for the last ${left}%`;
    }
    if (guessed.length > 0) {
      rest += `, with your what-if${guessed.length > 1 ? 's' : ''}`;
    }
    return hurdles.length > 0 ? `${rest}, and ${pass}` : rest;
  }

  protected needPercent(need: Need): number | null {
    return need.status === 'needed' ? need.average.ceil(1) : null;
  }

  protected track(task: RecordTask): Record<string, number> | null {
    const needs = this.needs();
    if (!needs || needs.task !== task) return null;
    return whatIfTrack(
      needs.rows.map(({ need }) =>
        need.status === 'needed'
          ? need.average.ceil(1)
          : need.status === 'certain'
            ? 0
            : Infinity
      )
    );
  }

  protected readonly article = (grade: string) =>
    /^[HN]/.test(grade) ? 'an' : 'a';

  protected nameOf(task: RecordTask): string {
    return task.name || `Assessment ${this.unit().tasks.indexOf(task) + 1}`;
  }

  protected gradeOf(task: RecordTask): string {
    return resultFromTasks([{ ...task, weight: 100 }])?.grade ?? '';
  }

  protected markGrade(task: RecordTask, mark: number | null): string {
    return this.gradeOf({ ...task, marks: [mark], hurdle: null }).toLowerCase();
  }

  protected howMany({ marks }: RecordTask): string {
    const done = marks.filter((mark) => mark !== null).length;
    if (marks.length === 1) return '';
    if (done === 0) return `, ${marks.length} of them`;
    return done === marks.length
      ? `, all ${done} done`
      : `, ${done} of ${marks.length} done`;
  }

  protected lastMark({ marks }: RecordTask): number {
    return marks.map((mark) => mark !== null).lastIndexOf(true) + 1;
  }

  protected highest({ marks }: RecordTask): number {
    return Math.max(...marks.map((mark) => mark ?? 0));
  }

  protected weightFor(task?: RecordTask): number {
    const others = this.unit().tasks.filter((other) => other !== task);
    const left = Fraction.of(100).minus(unitProgress(others).weights);
    return Math.max(0, left.round(6));
  }

  protected weightNote(left: number): string {
    if (left === 100) return '';
    return left > 0 ? `Only ${left}% left` : 'Lower another one first';
  }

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

  protected toggle() {
    const above = !this.open() && document.querySelector('article.open');
    const hold = holdStill(above ? this.host.nativeElement : null, true);
    this.open.set(!this.open());
    this.app.tick();
    hold();
  }

  protected set(change: Partial<RecordUnit>, held = this.host.nativeElement) {
    const hold = holdStill(held);
    this.changed.emit({ ...this.unit(), ...change });
    this.app.tick();
    hold();
  }

  protected aim(mark: number) {
    this.set(aimAt(this.unit(), mark));
  }

  protected typeInRow(mark: number | null) {
    if (!this.tries()) this.set({ mark });
    else if (mark !== null) this.aim(mark);
  }

  protected forget() {
    this.set({
      guess: null,
      tasks: this.unit().tasks.map((task) => ({ ...task, guess: null })),
    });
  }

  private touched?: RecordUnit;

  protected touch() {
    this.touched = this.unit();
  }

  protected scroll() {
    const { touched } = this;
    setTimeout(() => {
      if (touched && touched !== this.unit())
        this.set(touched, this.editor()?.nativeElement);
    });
  }

  protected setOutcome(value: string, held: HTMLElement) {
    const outcome = OUTCOMES.find((known) => known === value) ?? null;
    this.set({ outcome }, held);
  }

  protected setTask(task: RecordTask, change: Partial<RecordTask>) {
    const tasks = this.unit().tasks.map((old) =>
      old === task ? { ...old, ...change } : old
    );
    this.set({ tasks }, this.editor()?.nativeElement);
  }

  protected setMark(task: RecordTask, index: number, mark: number | null) {
    const marks = task.marks.map((old, i) => (i === index ? mark : old));
    this.setTask(task, { marks });
  }

  protected setCount(task: RecordTask, length: number) {
    const marks = Array.from({ length }, (_, i) => task.marks[i] ?? null);
    this.setTask(task, { marks });
  }

  protected focusNext(event: Event, index: number) {
    event.preventDefault();
    const card = this.editor()?.nativeElement;
    const boxes = card?.querySelectorAll<HTMLElement>('.box input');
    const next = boxes?.[index + 1];
    (next ?? card?.querySelector<HTMLElement>('.done'))?.focus();
  }

  protected fillIn(button: HTMLElement) {
    const unit = this.unit();
    if (unit.handbookYear === null) return this.addTask();
    if (this.filling()) return;
    this.filling.set(true);
    button.focus({ preventScroll: true });
    this.handbook
      .tasksOf(unit.code)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((found) => {
        this.filling.set(false);
        const stayed = document.activeElement === button;
        if (this.unit() !== unit) return;
        if (found.tasks) this.set(found);
        if (!stayed) return;
        if (!found.tasks) return this.addTask();
        if (!this.open()) this.toggle();
        this.host.nativeElement
          .querySelector<HTMLElement>('.assessment')
          ?.focus({ preventScroll: true });
      });
  }

  protected addTask() {
    if (this.unit().tasks.length >= MOST_TASKS) return;
    const page = this.host.nativeElement;
    const tiles = page.querySelectorAll<HTMLElement>('.assessment');
    const id = nextId(this.unit().tasks);
    this.turnTo(id, Array.from(tiles).at(-1) ?? page, '.task-name', () => {
      const { tasks } = this.unit();
      const left = this.weightFor();
      const added: RecordTask = {
        id,
        name: '',
        weight: left < 100 ? left : 0,
        marks: [null],
        outOf: 100,
        hurdle: null,
        guess: null,
      };
      this.open.set(true);
      this.changed.emit({ ...this.unit(), tasks: [...tasks, added] });
    });
  }

  protected edit(id: number | null, tile: HTMLElement) {
    this.turnTo(id, tile, '.score input');
  }

  private turnTo(
    id: number | null,
    tile: HTMLElement,
    field: string,
    change = () => {}
  ) {
    const { activeElement } = document;
    if (activeElement instanceof HTMLElement) activeElement.blur();
    this.app.tick();
    const card = () => this.editor()?.nativeElement;
    const slip = card()?.querySelector<HTMLElement>('[aria-invalid]');
    if (slip) return slip.focus();
    const hold = holdStill(id === null ? null : tile, true, card);
    change();
    this.editing.set(id);
    this.app.tick();
    (card()?.querySelector<HTMLElement>(field) ?? tile).focus();
    hold();
    if (id === null)
      this.host.nativeElement
        .querySelector('.needs')
        ?.scrollIntoView({ block: 'nearest' });
  }

  protected release() {
    this.released.set(true);
    this.app.tick();
    this.host.nativeElement
      .querySelector<HTMLElement>('.release input')
      ?.focus();
  }
}
