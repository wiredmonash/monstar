import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { GradeStairsComponent } from '@features/grades/grade-stairs/grade-stairs.component';
import { GetUnitService } from '@features/units/get-unit.service';
import { UnitCardComponent } from '@features/units/unit-card/unit-card.component';
import { IUnit } from '@features/units/unit.schema';
import { Observable, of, throwError } from 'rxjs';
import { FaqComponent } from './faq/faq.component';
import { HeroComponent } from './hero/hero.component';
import { HomeComponent } from './home.component';
import { SponsorsComponent } from './sponsors/sponsors.component';

describe('HomeComponent popular units', () => {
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
          FaqComponent,
          GradeStairsComponent,
          HeroComponent,
          SponsorsComponent,
          UnitCardComponent,
        ],
      },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    const fixture = TestBed.createComponent(HomeComponent);
    // The request goes out in ngAfterViewInit, after the first render
    fixture.detectChanges(false);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it('replaces the skeletons with a message when the request fails', () => {
    const page = render(throwError(() => new Error('500')));

    expect(page.querySelector('p-skeleton')).toBeNull();
    expect(page.textContent).toContain('No popular units to show right now.');
  });

  it('shows the units when they arrive', () => {
    const page = render(of([{ unitCode: 'fit1045' } as IUnit]));

    expect(page.querySelector('app-unit-card')).not.toBeNull();
    expect(page.textContent).not.toContain('No popular units');
  });
});
