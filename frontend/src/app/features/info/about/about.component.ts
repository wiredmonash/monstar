import { DecimalPipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { useCanonical } from '@shared/seo.service';
import { CONTRIBUTORS } from './contributors';
import { drawStars } from './engine/night-sky';
import { GitHubService } from './github.service';

@Component({
  selector: 'app-about',
  standalone: true,
  imports: [DecimalPipe],
  templateUrl: './about.component.html',
  styleUrl: './about.component.scss',
})
export class AboutComponent {
  private readonly contributors = toSignal(
    inject(GitHubService).getContributors(),
    { initialValue: CONTRIBUTORS }
  );

  protected readonly total = computed(() =>
    this.contributors().reduce((sum, person) => sum + person.contributions, 0)
  );
  protected readonly sky = computed(() =>
    this.contributors().map((person, rank) => ({
      ...person,
      ...drawStars(person, rank),
    }))
  );

  constructor() {
    useCanonical('/about');
  }
}
