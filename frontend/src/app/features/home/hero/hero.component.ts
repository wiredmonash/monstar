import {
  animate,
  state,
  style,
  transition,
  trigger,
} from '@angular/animations';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-hero',
  standalone: true,
  imports: [RouterLink],
  animations: [
    // * Animation for subheader text fade in/out
    trigger('fadeInOut', [
      state('in', style({ opacity: 1 })),
      state('out', style({ opacity: 0 })),
      transition('in => out', animate('500ms ease-out')),
      transition('out => in', animate('500ms ease-in')),
    ]),
  ],
  templateUrl: './hero.component.html',
  styleUrl: './hero.component.scss',
})
export class HeroComponent implements OnInit, OnDestroy {
  // Subheader variables
  subheaders: string[] = [
    'Unit reviews by Monash students',
    'What unit should I do bro?',
    'Did someone say HD? 🎓',
    'WAM booster or WAM tanker?',
    'Saving WAMs since 2025',
    '6,000 units. Pick four.',
    'Find out now, not in week 3',
    "We sat through it so you don't have to",
    "It's easy, says your mate with a 94 WAM",
    'By students who should be studying',
    "What the handbook won't tell you",
    'Has anyone done this unit?',
    'Is it worth the 8am?',
    'One elective left. Any ideas?',
    'Can I still get an HD?',
    "Still reading? The button's right there.",
  ];
  subheaderCurrentIndex: number = 0;
  private unseenIndices: number[] = [];
  subheaderState: 'in' | 'out' = 'in';
  subheaderChangeSeconds: number = 4;
  subheaderChangeSecondsBuffer: number = 0.5;
  private intervalId?: ReturnType<typeof setInterval>;

  ngOnInit() {
    this.startSubheaderRotation();
  }

  ngOnDestroy(): void {
    if (this.intervalId) clearInterval(this.intervalId);
  }

  private startSubheaderRotation() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.intervalId = setInterval(() => {
      this.subheaderState = 'out';

      // Update text and fade in after animation
      setTimeout(() => {
        if (this.unseenIndices.length === 0) {
          this.unseenIndices = [...this.subheaders.keys()].filter(
            (i) => i !== this.subheaderCurrentIndex
          );
        }

        const pick = Math.floor(Math.random() * this.unseenIndices.length);
        [this.subheaderCurrentIndex] = this.unseenIndices.splice(pick, 1);

        this.subheaderState = 'in';
      }, this.subheaderChangeSecondsBuffer * 1000);
    }, this.subheaderChangeSeconds * 1000);
  }
}
