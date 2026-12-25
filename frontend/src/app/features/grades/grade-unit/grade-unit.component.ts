import { Component, computed, input, model, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Fraction } from '../engine/fraction';
import { BANDS, Need, unitProgress } from '../engine/grade-math';
import {
  finalResult,
  nextId,
  RecordTask,
  isPassFail,
  MOST_ITEMS,
  RecordUnit,
  tasksWhatIf,
  UNCOUNTED,
  unitNeeds,
  whatIfResult,
} from '../engine/grade-record';
import { readNumber } from '../read-number';
import { whatIfTrack } from './what-if-track';

const UNIT_TRACK = whatIfTrack(
  BANDS.filter((band) => band.from > 0)
    .map((band) => band.from)
    .reverse()
);

@Component({
  selector: 'app-grade-unit',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './grade-unit.component.html',
  styleUrl: './grade-unit.component.scss',
})
export class GradeUnitComponent {
  readonly unit = input.required<RecordUnit>();
  readonly open = model(false);
  readonly changed = output<RecordUnit>();
  readonly removed = output<void>();

  protected readonly uncounted = UNCOUNTED;
  protected readonly unitTrack = UNIT_TRACK;

  protected readonly result = computed(() => finalResult(this.unit()));
  protected readonly tasksGuess = computed(() => tasksWhatIf(this.unit()));
  protected readonly whatIf = computed(() => whatIfResult(this.unit()));
  protected readonly grade = computed(() => {
    const result = this.result();
    if (result === 'uncounted') return { text: '–', kind: 'none' };
    const shown = result ?? this.whatIf();
    if (!shown) return { text: '?', kind: 'none' };
    return { text: shown.grade, kind: shown.grade.toLowerCase() };
  });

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
  protected readonly weights = computed(() => this.progress().weights.round(2));
  /** The mark the tasks add up to, shown until a released mark is typed. */
  protected readonly taskMark = computed(() => {
    const result = this.result();
    return this.unit().mark === null && result && result !== 'uncounted'
      ? result.mark
      : null;
  });
  protected readonly needs = computed(() =>
    this.result() === null ? unitNeeds(this.unit().tasks) : null
  );
  protected readonly best = computed(() => {
    const missed = this.needs()?.rows.find(
      (row) => row.need.status === 'impossible'
    );
    return missed?.need.status === 'impossible' ? missed.need.best : null;
  });

  protected readonly readNumber = readNumber;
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

  /* --------------------------------- Edits -------------------------------- */

  protected set(change: Partial<RecordUnit>) {
    this.changed.emit({ ...this.unit(), ...change });
  }

  protected setOutcome(event: Event) {
    const { value } = event.target as HTMLSelectElement;
    this.set({ outcome: (value || null) as RecordUnit['outcome'] });
  }

  protected setMark(event: Event) {
    this.set({ mark: readNumber(event) });
  }

  protected setTask(task: RecordTask, change: Partial<RecordTask>) {
    this.set({
      tasks: this.unit().tasks.map((old) =>
        old === task ? { ...old, ...change } : old
      ),
    });
  }

  protected setWeight(task: RecordTask, event: Event) {
    const weight = readNumber(event, 0);
    const change = { ...task, weight };
    if (isPassFail(change) === isPassFail(task)) {
      this.setTask(task, { weight });
    } else {
      this.setTask(task, { weight, ...this.hurdleScale(weight) });
    }
  }

  protected setOutOf(task: RecordTask, event: Event) {
    const outOf = readNumber(event, 100);
    this.setTask(task, {
      outOf,
      mark: task.mark === null ? null : Math.min(task.mark, outOf),
    });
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
    if (tasks.length >= MOST_ITEMS) return;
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
  }

  protected removeTask(task: RecordTask) {
    this.set({ tasks: this.unit().tasks.filter((old) => old !== task) });
  }

  protected missedHurdle(task: RecordTask): boolean {
    return unitProgress([task]).hurdleMissed;
  }
}
