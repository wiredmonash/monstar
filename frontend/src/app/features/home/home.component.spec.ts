import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { PicnicRugComponent } from '@features/free-time/picnic-rug/picnic-rug.component';
import { GradeStairsComponent } from '@features/grades/grade-stairs/grade-stairs.component';
import { KIND_PAGES } from '@features/jobs/jobs-board.seo';
import { PLACES } from '@features/jobs/places';
import { GetUnitService } from '@features/units/get-unit.service';
import { NewUnitPostersComponent } from '@features/units/new-units/new-unit-posters/new-unit-posters.component';
import { UnitCardComponent } from '@features/units/unit-card/unit-card.component';
import { IUnit } from '@features/units/unit.schema';
import { defer, Observable, of, throwError } from 'rxjs';
import { FaqComponent } from './faq/faq.component';
import { HeroComponent } from './hero/hero.component';
import { HomeComponent } from './home.component';
import { SponsorsComponent } from './sponsors/sponsors.component';

describe('HomeComponent popular units', () => {
  const frame = window.frameElement as HTMLElement;

  afterEach(() => (frame.style.width = ''));

  const render = (popularUnits: Observable<IUnit[]>) => {
    TestBed.configureTestingModule({
      imports: [HomeComponent, NoopAnimationsModule],
      providers: [
        provideRouter([]),
        {
          provide: GetUnitService,
          useValue: { getPopularUnits: () => popularUnits },
        },
      ],
    });
    TestBed.overrideComponent(HomeComponent, {
      remove: {
        imports: [
          PicnicRugComponent,
          FaqComponent,
          GradeStairsComponent,
          HeroComponent,
          NewUnitPostersComponent,
          SponsorsComponent,
          UnitCardComponent,
        ],
      },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    const fixture = TestBed.createComponent(HomeComponent);
    // The request goes out in ngAfterViewInit, after the first render
    fixture.detectChanges(false);
    fixture.autoDetectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it('replaces the skeletons with a message when the request fails', () => {
    const page = render(throwError(() => new Error('500')));

    expect(page.querySelector('p-skeleton')).toBeNull();
    expect(page.textContent).toContain('No popular units to show right now.');
  });

  it('still links to the noticeboard and each kind of place when units fail to load', () => {
    const page = render(throwError(() => new Error('500')));
    const links = page.querySelectorAll('app-job-stalls a');

    expect(Array.from(links, (link) => link.getAttribute('href'))).toEqual([
      '/jobs',
      ...KIND_PAGES.map(({ kind }) => `/jobs/${kind}`),
    ]);
    for (const { kind, phrase } of KIND_PAGES) {
      const stall = page.querySelector(
        `app-job-stalls a[href="/jobs/${kind}"]`
      );
      expect(stall?.textContent?.toLowerCase()).toContain(phrase.toLowerCase());
      const logos = PLACES.filter((place) => place.kind === kind).map(
        (place) => place.logo
      );
      const images = Array.from(stall?.querySelectorAll('.logos img') ?? []);
      expect(images.length).toBe(4);
      for (const image of images) {
        expect(logos).toContain(image.getAttribute('src') ?? '');
      }
    }
  });

  it('shows the units when they arrive', () => {
    const page = render(of([{ unitCode: 'fit1045' } as IUnit]));

    expect(page.querySelector('app-unit-card')).not.toBeNull();
    expect(page.textContent).not.toContain('No popular units');
  });

  it('asks for them once, when the screen is first wider than a phone', async () => {
    const carousel = 'h2 + p-carousel app-unit-card';
    const nothing = 'app-sponsors + .see-more-button-row';
    const settlesOn = async (width: number, shown: string) => {
      const start = performance.now();
      frame.style.width = `${width}px`;
      while (!page.querySelector(shown) && performance.now() - start < 3000) {
        await new Promise((done) => setTimeout(done, 20));
      }
      expect(window.innerWidth).toBe(width);
      expect(page.querySelector(shown)).withContext(shown).not.toBeNull();
    };
    let requests = 0;

    frame.style.width = '440px';
    expect(window.innerWidth).toBe(440);
    const page = render(
      defer(() => {
        requests++;
        return of([{ unitCode: 'fit1045' } as IUnit]);
      })
    );
    expect(page.querySelector(nothing)).not.toBeNull();
    expect(requests).toBe(0);

    await settlesOn(441, carousel);
    await settlesOn(440, nothing);
    await settlesOn(441, carousel);
    expect(requests).toBe(1);
  });
});
