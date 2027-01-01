import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { environment } from 'environments/environment';
import { IElective } from '../unit.schema';

@Injectable({ providedIn: 'root' })
export class ElectivesService {
  private readonly http = inject(HttpClient);

  readonly units = signal<IElective[] | undefined>(undefined);
  readonly loadFailed = signal(false);

  load() {
    this.loadFailed.set(false);
    this.http
      .get<IElective[]>(`${environment.apiV2Url}/units/electives`)
      .subscribe({
        next: (units) => this.units.set(units),
        error: () => this.loadFailed.set(true),
      });
  }
}
