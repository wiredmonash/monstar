import {
  animate,
  state,
  style,
  transition,
  trigger,
} from '@angular/animations';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { ShinyMonstarTitleComponent } from '../shiny-monstar-title/shiny-monstar-title.component';

@Component({
  selector: 'app-hero',
  standalone: true,
  imports: [ButtonModule, ShinyMonstarTitleComponent],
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
    'Best reviews for Monash Uni',
    'Login with your Monash Google account',
    'Find the best units for you!',
    "Don't be afraid, just write a review! 💪",
    "Don't be afraid, just write a review! 💪",
    "Don't be afraid, just write a review! 💪",
    "Don't be afraid, just write a review! 💪",
    'What units should I take next semester?',
    'Rate and review your favourite units!',
    "What's a WAM booster?",
    'What unit should I do bro?',
    'Yes, we have all the units you need!',
    'Also check out our unit map!',
    'Made by students for students!',
    'Discover units with highest satisfaction',
    'Find units that align with your interests',
    'Your one-stop shop for unit reviews',
    "Learn from others' experiences",
    'Honest reviews from real students',
    'Plan your degree path with confidence',
    'Stay ahead with student recommendations',
    'Helping you choose better units since 2025',
    'Did someone say HD? 🎓',
    'Maximise your learning potential',
    'Units rated by students like you',
    'Easy units? Hard units? We got you covered!',
    'Find the units everyone is raving about',
    'By WIRED, for Monash students everywhere',
    'Procrastinating unit selection? We can help!',
    'Unlock the secrets of unit selection',
    'Pro tip: check reviews before enrolling',
    'Make informed choices for your degree',
    'Time to level up your unit game!',
    'The units students actually recommend',
    'Find your next favorite unit here',
  ];
  subheaderCurrentIndex: number = 0;
  subheaderState: 'in' | 'out' = 'in';
  subheaderChangeSeconds: number = 4;
  subheaderChangeSecondsBuffer: number = 0.5;
  private intervalId: any; // The ID of the interval used for deletion

  // Emotes
  emotes: string[] = [];
  emoteLoadingComplete: boolean = false;
  loadedEmotes: number = 0;
  totalEmotes: number = 0;

  constructor(private router: Router) {}

  ngOnInit() {
    this.startSubheaderRotation();
    this.preloadEmotes();
  }

  ngOnDestroy(): void {
    if (this.intervalId) clearInterval(this.intervalId);
  }

  private preloadEmotes(): void {
    const emoteList = [
      'emotes/emote-angry.webp',
      'emotes/emote-cool.webp',
      'emotes/emote-fine.webp',
      'emotes/emote-nerd.webp',
      'emotes/emote-study.webp',
    ];

    this.totalEmotes = emoteList.length;

    // Only populate emotes array after all images are loaded
    emoteList.forEach((emotePath) => {
      const img = new Image();
      img.onload = () => {
        this.loadedEmotes++;
        if (this.loadedEmotes === this.totalEmotes) {
          this.emotes = emoteList;
          this.emoteLoadingComplete = true;
        }
      };
      img.onerror = () => {
        // Still count errors to avoid hanging if images fail to load
        this.loadedEmotes++;
      };
      img.src = emotePath;
    });
  }

  /**
   * Starts the subheader rotation animation
   */
  private startSubheaderRotation() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.intervalId = setInterval(() => {
      this.subheaderState = 'out';

      // Update text and fade in after animation
      setTimeout(() => {
        // Store previous index
        const prevIndex = this.subheaderCurrentIndex;

        // Generate array of all possible indices except current
        const availableIndices = Array.from(
          { length: this.subheaders.length },
          (_, i) => i
        ).filter((i) => i !== prevIndex);

        // Get a random index
        const randomIndex = Math.floor(Math.random() * availableIndices.length);
        this.subheaderCurrentIndex = availableIndices[randomIndex];

        // Fade in the new subheader
        this.subheaderState = 'in';
      }, this.subheaderChangeSecondsBuffer * 1000);
    }, this.subheaderChangeSeconds * 1000);
  }

  navigateTo(nav: string) {
    this.router.navigate([nav]);
  }
}
