import { TestBed } from '@angular/core/testing';
import { BusyTimes } from '../engine/free-time.types';
import { groupWeek } from '../engine/group-week';
import { GroupWeekComponent } from './group-week.component';

describe('GroupWeekComponent', () => {
  it('says in words who is busy and when everyone is free', () => {
    const monday = '2027-03-01';
    const member = (busy: BusyTimes['busy']) => ({
      name: '',
      busy,
      until: null,
    });
    const members = [
      member({ 1: [[540, 720]], 3: [[480, 780]], 4: [[480, 1080]] }),
      member({ 1: [[840, 960]], 3: [[780, 1080]] }),
      member({ 3: [[480, 660]] }),
    ];
    const fixture = TestBed.createComponent(GroupWeekComponent);
    fixture.componentRef.setInput('names', ['Mia', 'Sam', 'Leo']);
    fixture.componentRef.setInput('week', groupWeek(members, monday));
    fixture.componentRef.setInput('today', monday);
    fixture.detectChanges();
    const days = () =>
      Array.from<HTMLElement>(
        fixture.nativeElement.querySelectorAll('section')
      ).map((day) =>
        Array.from(day.querySelectorAll('li, p'), (line) =>
          line.textContent
            ?.replaceAll('\u200b', '')
            .replace(/\s+/g, ' ')
            .replace(' ,', ',')
            .trim()
        )
      );

    const [mon, tue, wed, thu] = days();
    expect(mon).toEqual([
      'Mia, busy 9 am to 12 pm',
      'Sam, busy 2 to 4 pm',
      'Leo, free all day',
      'Everyone is free 12–2',
      'Everyone is free 4–6',
    ]);
    expect(tue.at(-1)).toBe('Everyone is free 8–6');
    expect(wed.at(-1)).toBe('1–6 without Sam');
    expect(thu.at(-1)).toBe('8–6 without you');

    const unknown = [members[0], null, members[2]];
    fixture.componentRef.setInput('week', groupWeek(unknown, monday));
    fixture.detectChanges();
    expect(days()[0]).toEqual([
      'Mia, busy 9 am to 12 pm',
      'Sam, not known yet',
      'Leo, free all day',
      '12–6 without Sam',
    ]);
  });
});
