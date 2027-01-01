import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { KIND_PAGES } from '../jobs-board.seo';

@Component({
  selector: 'app-job-stalls',
  standalone: true,
  imports: [NgOptimizedImage, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './job-stalls.component.html',
  styleUrl: './job-stalls.component.scss',
})
export class JobStallsComponent {
  protected readonly pages = KIND_PAGES;
  protected readonly stalls = {
    paid: {
      robot: 'emotes/emote-default-256.webp',
      examples: 'Bar shifts, admin, internships',
      logos: [
        'places/monash.webp',
        'places/mac.webp',
        'sponsors/msa.png',
        'places/mga.webp',
      ],
    },
    volunteering: {
      robot: 'emotes/emote-nerd-256.webp',
      examples: 'Workshops, tours, events',
      logos: [
        'places/robogals.webp',
        'sponsors/msa.png',
        'places/monsu.webp',
        'places/embrace.webp',
      ],
    },
    'student-teams': {
      robot: 'emotes/emote-study-256.webp',
      examples: 'Rockets, rovers, race cars',
      logos: [
        'places/hpr.webp',
        'places/nova-rover.webp',
        'places/motorsport.webp',
        'sponsors/wired.svg',
      ],
    },
  };
}
