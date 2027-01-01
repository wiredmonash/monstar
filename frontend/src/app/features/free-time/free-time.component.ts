import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { useCanonical } from '@shared/seo.service';
import { FreeTimeService } from './free-time.service';

@Component({
  selector: 'app-free-time',
  standalone: true,
  imports: [RouterLink, RouterOutlet],
  providers: [FreeTimeService],
  templateUrl: './free-time.component.html',
  styleUrl: './free-time.component.scss',
  host: {
    '(document:visibilitychange)': 'wake()',
    '(window:focus)': 'wake()',
  },
})
export class FreeTimeComponent {
  protected readonly store = inject(FreeTimeService);
  protected readonly isNotSaved = computed(() =>
    ['waiting', 'refused'].includes(this.store.save.status())
  );

  constructor() {
    useCanonical('/free-time');
  }

  protected wake() {
    if (document.visibilityState === 'visible') this.store.wake();
  }
}
