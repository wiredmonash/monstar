import { Component, computed, input } from '@angular/core';
import { GroupDay, Span } from '../engine/free-time.types';
import { CLOSES, OPENS } from '../engine/group-week';
import {
  dateText,
  longSpan,
  shortSpan,
  weekdayText,
} from '../engine/time-texts';

const HOURS = [8, 10, 12, 14, 16, 18];

const percent = (minutes: number) => (minutes / (CLOSES - OPENS)) * 100;

const placeOf = ([from, to]: Span) => ({
  left: `${percent(from - OPENS)}%`,
  width: `${percent(to - from)}%`,
});

const busyText = (spans: Span[] | null) => {
  if (!spans) return 'not known yet';
  return spans.length > 0
    ? `busy ${spans.map(longSpan).join(', ')}`
    : 'free all day';
};

@Component({
  selector: 'app-group-week',
  standalone: true,
  templateUrl: './group-week.component.html',
  styleUrl: './group-week.component.scss',
})
export class GroupWeekComponent {
  readonly week = input.required<GroupDay[]>();
  readonly names = input.required<string[]>();
  readonly today = input('');

  protected readonly hours = HOURS.map((hour, i) => ({
    left: `${percent(hour * 60 - OPENS)}%`,
    text: ['8 am', '10', '12', '2', '4', '6 pm'][i],
  }));
  protected readonly days = computed(() =>
    this.week().map(({ date, busy, free, most }) => ({
      date,
      weekday: weekdayText(date),
      day: dateText(date),
      people: busy.map((spans, i) => ({
        name: this.names()[i],
        text: busyText(spans),
        isKnown: spans !== null,
        bars: (spans ?? []).map(placeOf),
      })),
      free: free.map((span) => ({
        place: placeOf(span),
        text: shortSpan(span).replace('–', '\u200b–\u200b'),
      })),
      most: most && {
        place: placeOf(most.span),
        text: `${shortSpan(most.span)} without ${most.without === 0 ? 'you' : this.names()[most.without]}`,
      },
    }))
  );
}
