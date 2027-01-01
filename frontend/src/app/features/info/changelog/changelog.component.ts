import { formatDate } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { useCanonical } from '@shared/seo.service';
import { ButtonModule } from 'primeng/button';
import { SkeletonModule } from 'primeng/skeleton';
import { ChangelogData, ChangelogEntry } from './changelog';

@Component({
  selector: 'app-changelog',
  standalone: true,
  imports: [ButtonModule, SkeletonModule],
  templateUrl: './changelog.component.html',
  styleUrl: './changelog.component.scss',
})
export class ChangelogComponent {
  private readonly http = inject(HttpClient);
  private readonly changelog = signal<ChangelogData | null>(null);

  protected readonly loadFailed = signal(false);
  protected readonly years = computed(() =>
    this.changelog()?.records.map(({ year, entries }, yearIndex) => ({
      year,
      months: entries.map((entry, monthIndex) => ({
        name: this.monthName(entry),
        categories: Object.entries(entry.content).map(
          ([name, changes], index) => ({
            name,
            changes,
            open: signal(!yearIndex && !monthIndex && !index),
          })
        ),
      })),
    }))
  );

  constructor() {
    useCanonical('/changelog');
    this.loadChangelog();
  }

  protected loadChangelog(): void {
    this.loadFailed.set(false);
    this.http.get<ChangelogData>('changelog.json').subscribe({
      next: (changelog) => this.changelog.set(changelog),
      error: () => this.loadFailed.set(true),
    });
  }

  private monthName({ month, monthStart, monthEnd }: ChangelogEntry): string {
    return [month, monthStart, monthEnd]
      .filter((number) => number !== undefined)
      .map((number) => formatDate(new Date(2000, number - 1), 'LLLL', 'en'))
      .join(' to ');
  }
}
