import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { environment } from 'environments/environment';
import { INewUnit } from '../unit.schema';
import { EVERY_CAMPUS } from './engine/rolls';
import { Choices } from './new-units.types';

const EVERYTHING: Choices = { campus: EVERY_CAMPUS, level: [], faculty: [] };

@Injectable({ providedIn: 'root' })
export class NewUnitsService {
  private readonly http = inject(HttpClient);

  private readonly loaded = signal<INewUnit[] | undefined>(undefined);
  readonly units = computed(() => this.loaded()?.filter(({ newIn }) => newIn));
  readonly takeTwos = computed(() =>
    (this.loaded() ?? []).filter(({ tookOver }) => tookOver)
  );
  readonly loadFailed = signal(false);
  readonly year = computed(
    () => this.units()?.[0]?.newIn ?? new Date().getFullYear()
  );
  readonly choices = signal(EVERYTHING);
  readonly openTab = signal('');

  load() {
    if (this.loaded()) return;
    this.loadFailed.set(false);
    this.http.get<INewUnit[]>(`${environment.apiV2Url}/units/new`).subscribe({
      next: (units) => this.loaded.set(units),
      error: () => this.loadFailed.set(true),
    });
  }

  pick(change: Partial<Choices>) {
    this.choices.update((choices) => ({ ...choices, ...change }));
  }

  showAll() {
    this.choices.set(EVERYTHING);
  }
}
