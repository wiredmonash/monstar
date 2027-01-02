import { Component, computed, input } from '@angular/core';
import { BusyTimes } from '../engine/free-time.types';
import { groupWeek } from '../engine/group-week';
import { GroupWeekComponent } from '../group-week/group-week.component';

const MONDAY = '2027-03-01';
const NAMES = ['Mia', 'Sam', 'Priya'];
const BUSY: BusyTimes['busy'][] = [
  {
    1: [[600, 720]],
    2: [[540, 660]],
    3: [[480, 600]],
    4: [[720, 840]],
    5: [[540, 780]],
  },
  {
    1: [[780, 900]],
    2: [[600, 720]],
    3: [[660, 780]],
    4: [[600, 720]],
    5: [[600, 720]],
  },
  {
    1: [[960, 1080]],
    2: [[840, 960]],
    3: [[780, 1020]],
    4: [[840, 900]],
    5: [[840, 960]],
  },
];

@Component({
  selector: 'app-free-time-hero',
  standalone: true,
  imports: [GroupWeekComponent],
  templateUrl: './free-time-hero.component.html',
  styleUrl: './free-time-hero.component.scss',
})
export class FreeTimeHeroComponent {
  readonly locked = input(false);

  protected readonly week = groupWeek(
    BUSY.map((busy) => ({ name: '', busy, until: null })),
    MONDAY
  );
  protected readonly names = computed(() => (this.locked() ? [] : NAMES));
}
