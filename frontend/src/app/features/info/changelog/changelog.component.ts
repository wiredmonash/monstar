import { formatDate } from '@angular/common';
import { Component, signal } from '@angular/core';
import { useCanonical } from '@shared/seo.service';
import changelog from '../../../../../public/changelog.json';
import { ChangelogData, ChangelogEntry } from './changelog';

const { records }: ChangelogData = changelog;

@Component({
  selector: 'app-changelog',
  standalone: true,
  templateUrl: './changelog.component.html',
  styleUrl: './changelog.component.scss',
})
export class ChangelogComponent {
  protected readonly years = records.map(({ year, entries }) => ({
    year,
    months: entries.map((entry, monthIndex) => ({
      name: this.monthName(entry),
      categories: Object.entries(entry.content).map(
        ([name, changes], index) => ({
          id: `changes-${year}-${monthIndex}-${index}`,
          name,
          changes,
          above: signal(false),
        })
      ),
    })),
  }));

  constructor() {
    useCanonical('/changelog');
  }

  protected fitsOnlyAbove(name: HTMLElement, note: HTMLElement): boolean {
    const { top, bottom } = name.getBoundingClientRect();
    const height = note.offsetHeight;
    return bottom + height > innerHeight && top > height;
  }

  private monthName({ month, monthStart, monthEnd }: ChangelogEntry): string {
    return [month, monthStart, monthEnd]
      .filter((number) => number !== undefined)
      .map((number) => formatDate(new Date(2000, number - 1), 'LLLL', 'en'))
      .join(' to ');
  }
}
