import { HttpClient } from '@angular/common/http';
import { Component, OnInit } from '@angular/core';
import { useCanonical } from '@shared/seo.service';
import { SkeletonModule } from 'primeng/skeleton';
import { ChangelogData, ChangelogEntry, ChangelogYear } from './changelog';

@Component({
  selector: 'app-changelog',
  standalone: true,
  imports: [SkeletonModule],
  templateUrl: './changelog.component.html',
  styleUrl: './changelog.component.scss',
})
export class ChangelogComponent implements OnInit {
  changelogData: ChangelogData | null = null;
  loading: boolean = false;
  error: string = '';

  constructor(private http: HttpClient) {
    useCanonical('/changelog');
  }

  ngOnInit(): void {
    this.loadChangelog();
  }

  loadChangelog(): void {
    this.loading = true;
    this.error = '';
    this.http.get<ChangelogData>('changelog.json').subscribe({
      next: (data) => {
        this.changelogData = data;
        this.loading = false;
      },
      error: () => {
        this.error = 'Failed to load changelog. Please try again.';
        this.loading = false;
      },
    });
  }

  getMonthName(monthNum: number): string {
    const months = [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ];
    return months[monthNum - 1];
  }

  getMonthHeader(entry: ChangelogEntry, year: number): string {
    if (entry.monthStart && entry.monthEnd) {
      return `${this.getMonthName(entry.monthStart)} – ${this.getMonthName(entry.monthEnd)} ${year}`;
    } else if (entry.month) {
      return `${this.getMonthName(entry.month)} ${year}`;
    }
    return '';
  }

  isCategorized(content: ChangelogEntry['content']): boolean {
    return !Array.isArray(content);
  }

  getCategories(content: ChangelogEntry['content']): string[] {
    return Object.keys(content);
  }

  getItems(content: ChangelogEntry['content'], category = ''): string[] {
    return Array.isArray(content) ? content : content[category];
  }

  trackByYear(index: number, year: ChangelogYear): number {
    return year.year;
  }

  trackByIndex(index: number): number {
    return index;
  }
}
