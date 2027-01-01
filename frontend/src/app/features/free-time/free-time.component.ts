import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { useCanonical } from '@shared/seo.service';
import { MessageService } from 'primeng/api';
import { ToastModule } from 'primeng/toast';
import { FreeTimeService } from './free-time.service';

@Component({
  selector: 'app-free-time',
  standalone: true,
  imports: [RouterLink, RouterOutlet, ToastModule],
  providers: [FreeTimeService, MessageService],
  templateUrl: './free-time.component.html',
  styleUrl: './free-time.component.scss',
  host: { '(document:visibilitychange)': 'wake()' },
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
