import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
} from '@angular/core';

@Component({
  selector: 'app-sponsors',
  standalone: true,
  templateUrl: './sponsors.component.html',
  styleUrl: './sponsors.component.scss',
})
export class SponsorsComponent implements AfterViewInit, OnDestroy {
  // Sponsors data. tone and deco are the logo's colour mixed 22% and 38% into
  // white, so each logo sits on a lighter shade of itself.
  sponsors = [
    {
      name: 'WIRED Monash',
      role: 'Built by',
      url: 'https://wired.org.au/',
      site: 'wired.org.au',
      imagePath: 'sponsors/wired.svg',
      tone: '#e3c7ff',
      deco: '#ce9eff',
    },
    {
      name: 'Monash Student Association',
      role: 'In partnership with',
      url: 'https://msa.monash.edu/',
      site: 'msa.monash.edu',
      imagePath: 'sponsors/msa.png',
      tone: '#ffddc7',
      deco: '#ffc59e',
    },
  ];

  @ViewChild('sponsorsSection') sponsorsSection!: ElementRef<HTMLElement>;
  sponsorsInView: boolean = false;
  private sponsorsObserver?: IntersectionObserver;

  ngAfterViewInit() {
    this.sponsorsObserver = new IntersectionObserver(
      // One call can bring several changes, the oldest first
      (changes) => {
        if (!changes.some((change) => change.isIntersecting)) return;
        this.sponsorsInView = true;
        this.sponsorsObserver?.disconnect();
      },
      // In view once its top is above the bottom 15% of the screen
      { rootMargin: '0px 0px -15% 0px' }
    );
    this.sponsorsObserver.observe(this.sponsorsSection.nativeElement);
  }

  ngOnDestroy(): void {
    this.sponsorsObserver?.disconnect();
  }
}
