import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  OnDestroy,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { LONGEST_NAME } from '../engine/timetable';
import { FreeTimeService } from '../free-time.service';
import { LinkProblem } from '../free-time.types';
import { MyWeekComponent } from '../my-week/my-week.component';

const READ_AFTER = 400;

const PROBLEMS: Record<LinkProblem, string> = {
  wrong:
    'This is not the calendar link. It starts with https://my-timetable.monash.edu',
  old: 'This link is from last year. Copy the new one from Settings.',
  dead: "Allocate+ doesn't accept this link. Copy it from Settings again, or add your busy times by hand.",
  unreadable:
    "We can't read this calendar. Add your busy times by hand instead.",
  unreached:
    "Allocate+ didn't answer. Try again in a minute, or add your busy times by hand.",
};

@Component({
  selector: 'app-add-timetable',
  standalone: true,
  imports: [MyWeekComponent],
  templateUrl: './add-timetable.component.html',
  styleUrl: './add-timetable.component.scss',
})
export class AddTimetableComponent implements OnDestroy {
  readonly action = input.required<string>();
  readonly busy = input(false);
  readonly done = output();

  protected readonly store = inject(FreeTimeService);
  private readonly injector = inject(Injector);
  private readonly box =
    viewChild.required<ElementRef<HTMLInputElement>>('box');
  private readonly week = viewChild.required<ElementRef<HTMLElement>>('week');
  private timer?: ReturnType<typeof setTimeout>;
  private isGone = false;

  protected readonly longest = LONGEST_NAME;
  protected readonly reading = signal(false);
  protected readonly problem = signal<string | null>(null);
  protected readonly started = signal(
    [null, 'unreached'].includes(this.store.linkProblem()) &&
      (this.store.timetable().link !== null ||
        this.store.timetable().hours.length > 0)
  );
  protected readonly found = computed(() => {
    const { length } = this.store.week().flatMap(({ classes }) => classes);
    return length === 1 ? '1 class found' : `${length} classes found`;
  });
  protected readonly hasClasses = computed(
    () => this.store.timetable().classes.length > 0
  );

  ngOnDestroy() {
    this.isGone = true;
    clearTimeout(this.timer);
  }

  protected typed() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.read(), READ_AFTER);
  }

  protected async paste() {
    const box = this.box().nativeElement;
    try {
      box.value = await navigator.clipboard.readText();
      await this.read();
    } catch {
      box.focus();
    }
  }

  protected showWeek() {
    this.started.set(true);
    afterNextRender(() => this.week().nativeElement.focus(), {
      injector: this.injector,
    });
  }

  protected save(name: string) {
    this.store.update({ name: name.trim() });
    this.done.emit();
  }

  private async read() {
    const link = this.box().nativeElement.value;
    this.problem.set(null);
    if (!link) return;
    this.reading.set(true);
    const problem = await this.store.readLink(link);
    if (this.isGone) return;
    this.reading.set(false);
    if (problem) this.problem.set(PROBLEMS[problem]);
    else this.showWeek();
  }
}
