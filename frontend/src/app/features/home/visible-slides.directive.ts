import { AfterViewInit, Directive, ElementRef, OnDestroy } from '@angular/core';

/**
 * Lets the keyboard and screen readers into the slides on screen, and only those.
 *
 * PrimeNG marks nearly every slide of a circular carousel as hidden from screen
 * readers, the ones on screen included, and Tab still goes to the others.
 */
@Directive({
  selector: 'p-carousel[appVisibleSlides]',
  standalone: true,
})
export class VisibleSlidesDirective implements AfterViewInit, OnDestroy {
  private visibility?: IntersectionObserver;
  private changes = new MutationObserver(() => this.watchSlides());

  constructor(private host: ElementRef<HTMLElement>) {}

  ngAfterViewInit(): void {
    this.visibility = new IntersectionObserver(
      (entries) =>
        entries.forEach(
          ({ target, intersectionRatio }) =>
            ((target as HTMLElement).inert = intersectionRatio < 0.5)
        ),
      {
        root: this.host.nativeElement.querySelector(
          '.p-carousel-items-content'
        ),
        threshold: 0.5,
      }
    );
    this.watchSlides();
    this.changes.observe(this.host.nativeElement, {
      subtree: true,
      childList: true,
      attributeFilter: ['aria-hidden'],
    });
  }

  ngOnDestroy(): void {
    this.changes.disconnect();
    this.visibility?.disconnect();
  }

  private watchSlides() {
    this.host.nativeElement
      .querySelectorAll('.p-carousel-item')
      .forEach((slide) => {
        this.visibility?.observe(slide);
        // Inert already hides a slide from screen readers
        if (slide.hasAttribute('aria-hidden'))
          slide.removeAttribute('aria-hidden');
      });
  }
}
