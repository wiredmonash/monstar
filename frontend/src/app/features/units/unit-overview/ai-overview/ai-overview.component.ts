import { Component, Input } from '@angular/core';

// PrimeNG modules
import { CardModule } from 'primeng/card';

// App specific models
import { AiOverview, IUnitDeeplyPopulated } from '../../unit.schema';
import { SkeletonModule } from 'primeng/skeleton';

@Component({
  selector: 'app-ai-overview',
  standalone: true,
  imports: [CardModule, SkeletonModule],
  templateUrl: './ai-overview.component.html',
  styleUrl: './ai-overview.component.scss',
})
export class AiOverviewComponent {
  window = window;

  @Input() unit: IUnitDeeplyPopulated | undefined;

  get aiOverview(): AiOverview | null {
    return this.unit?.aiOverview || null;
  }

  getFormattedDate(format: 'short' | 'default' = 'default'): string {
    if (!this.aiOverview?.generatedAt) return '';

    const date: Date = new Date(this.aiOverview.generatedAt);

    if (format == 'short') {
      return date.toLocaleDateString('en-AU');
    }

    return date.toLocaleDateString('en-AU', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone: 'Australia/Melbourne', // The same date as in the server's HTML
    });
  }

  getModelIcon(): string {
    if (!this.aiOverview?.model) return '';

    const model = this.aiOverview.model.toLowerCase();
    if (model.includes('gemini')) {
      return 'pi pi-google';
    }

    return 'pi pi-sparkles';
  }
}
