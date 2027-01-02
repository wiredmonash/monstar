import { Component, computed, inject } from '@angular/core';
import { OwnClass } from '../engine/free-time.types';
import { CLOSES, OPENS } from '../engine/group-week';
import { longSpan, timeText } from '../engine/time-texts';
import { hourKey } from '../engine/timetable';
import { FreeTimeService } from '../free-time.service';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

const UNIT_CODE = /^([A-Z]{3})(\d{4})$/;

const toggle = (list: string[], item: string) =>
  list.includes(item)
    ? list.filter((other) => other !== item)
    : [...list, item];

@Component({
  selector: 'app-my-week',
  standalone: true,
  templateUrl: './my-week.component.html',
  styleUrl: './my-week.component.scss',
})
export class MyWeekComponent {
  protected readonly store = inject(FreeTimeService);

  protected readonly press = matchMedia('(pointer: coarse)').matches
    ? 'Tap'
    : 'Click';
  protected readonly hasClasses = computed(() =>
    this.store.week().some(({ classes }) => classes.length > 0)
  );
  protected readonly hours = computed(() => {
    const classes = this.store.week().flatMap((day) => day.classes);
    const first = Math.min(OPENS, ...classes.map(({ from }) => from));
    const last = Math.max(CLOSES, ...classes.map(({ to }) => to));
    const from = Math.floor(first / 60);
    const count = Math.ceil(last / 60) - from;
    return Array.from({ length: count }, (_, i) => from + i);
  });
  protected readonly days = computed(() => {
    const today = this.store.now().getDay();
    const [from] = this.hours();
    const percent = (minutes: number) =>
      (minutes / 60 / this.hours().length) * 100;
    return this.store.week().map(({ weekday, classes, lanes }) => ({
      weekday,
      name: DAYS[weekday],
      isToday: weekday === today,
      classes: classes.map((item) => ({
        ...item,
        name: item.code.replace(UNIT_CODE, '$1\u200b$2'),
        when: `${DAYS[weekday]} ${longSpan([item.from, item.to])}`,
        left: percent(item.from - from * 60),
        width: percent(item.to - item.from),
        top: (item.lane / lanes) * 100,
        height: 100 / lanes,
      })),
    }));
  });

  protected readonly timeText = (hour: number) => timeText(hour * 60);

  protected isBusy(weekday: number, hour: number) {
    return this.store.timetable().hours.includes(hourKey(weekday, hour));
  }

  protected toggleHour(weekday: number, hour: number) {
    const { hours } = this.store.timetable();
    this.store.update({ hours: toggle(hours, hourKey(weekday, hour)) });
  }

  protected toggleClass({ key }: OwnClass) {
    const { skipped } = this.store.timetable();
    this.store.update({ skipped: toggle(skipped, key) });
  }

  protected move(event: Event, button: HTMLElement, by: 'next' | 'previous') {
    const neighbour = button[`${by}ElementSibling`];
    if (!(neighbour instanceof HTMLElement)) return;
    event.preventDefault();
    neighbour.focus();
  }
}
