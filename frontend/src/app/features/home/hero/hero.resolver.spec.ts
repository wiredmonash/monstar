import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { HeroComponent } from './hero.component';
import { heroResolver } from './hero.resolver';

describe('heroResolver', () => {
  it('has every picture there when the hero appears', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: '',
            component: HeroComponent,
            resolve: { hero: heroResolver },
          },
        ]),
        provideNoopAnimations(),
      ],
    });
    const { routeNativeElement } = await RouterTestingHarness.create('/');
    const pictures = Array.from(
      routeNativeElement?.querySelectorAll('img') ?? []
    );

    expect(pictures.length).toBeGreaterThan(0);
    expect(
      pictures.filter((picture) => !picture.complete || !picture.naturalWidth)
    ).toEqual([]);
  });

  it('shows the page without a picture that is missing', async () => {
    spyOn(HTMLImageElement.prototype, 'decode').and.rejectWith();

    await expectAsync(heroResolver()).toBeResolved();
  });

  it('stops waiting for a picture that never comes', async () => {
    jasmine.clock().install();
    spyOn(HTMLImageElement.prototype, 'decode').and.returnValue(
      new Promise(() => {})
    );
    const wait = heroResolver();
    jasmine.clock().tick(3000);

    await expectAsync(wait).toBeResolved();
    jasmine.clock().uninstall();
  });
});
