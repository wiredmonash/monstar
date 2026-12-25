import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { CarouselModule } from 'primeng/carousel';
import { VisibleSlidesDirective } from './visible-slides.directive';

@Component({
  standalone: true,
  imports: [CarouselModule, VisibleSlidesDirective],
  template: `
    <p-carousel
      appVisibleSlides
      [value]="[1, 2, 3, 4, 5, 6]"
      [numVisible]="3"
      [circular]="true"
    >
      <ng-template let-n pTemplate="item">
        <a href="#">{{ n }}</a>
      </ng-template>
    </p-carousel>
  `,
})
class HostComponent {}

describe('VisibleSlidesDirective', () => {
  it('lets the keyboard and screen readers into the slides on screen only', async () => {
    const page = TestBed.configureTestingModule({
      imports: [HostComponent, NoopAnimationsModule],
    }).createComponent(HostComponent);
    const host: HTMLElement = page.nativeElement;
    const reachable = () =>
      Array.from(host.querySelectorAll('a'))
        .filter((link) => !link.closest('[inert], [aria-hidden="true"]'))
        .map((link) => link.textContent)
        .join();
    // The slides move for half a second
    const settlesOn = async (slides: string) => {
      const start = performance.now();
      while (reachable() !== slides && performance.now() - start < 3000) {
        page.detectChanges();
        await new Promise((done) => setTimeout(done, 50));
      }
      expect(reachable()).toBe(slides);
    };
    const press = (button: string) =>
      host.querySelector<HTMLElement>(`.p-carousel-${button}`)!.click();

    await settlesOn('1,2,3');
    press('next');
    await settlesOn('2,3,4');
    press('prev');
    await settlesOn('1,2,3');
  });
});
