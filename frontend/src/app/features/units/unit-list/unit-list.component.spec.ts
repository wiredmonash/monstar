import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationRef, Injector, NgZone } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  ActivatedRoute,
  convertToParamMap,
  Event,
  NavigationEnd,
  NavigationStart,
  Router,
  Scroll,
} from '@angular/router';
import { GetUnitService } from '../get-unit.service';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { UnitDiscoveryService } from './unit-discovery.service';
import { UnitIndexService } from './unit-index.service';
import { UnitListComponent } from './unit-list.component';

describe('UnitListComponent', () => {
  let unitService: jasmine.SpyObj<GetUnitService>;
  let router: jasmine.SpyObj<Router>;
  let events: Subject<Event>;
  let component: UnitListComponent;

  beforeEach(() => {
    unitService = jasmine.createSpyObj<GetUnitService>('GetUnitService', [
      'getUnitsFiltered',
    ]);
    unitService.getUnitsFiltered.and.returnValue(of({ units: [], total: 100 }));
    events = new Subject();
    router = jasmine.createSpyObj<Router>(
      'Router',
      ['navigate', 'getCurrentNavigation', 'createUrlTree', 'serializeUrl'],
      { events, url: '/list' }
    );
    // Each card is a link
    router.serializeUrl.and.returnValue('/unit');
    localStorage.clear();
    history.replaceState(null, '');
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        UnitDiscoveryService,
        {
          provide: UnitIndexService,
          useValue: {
            changed$: NEVER,
            find: () => undefined,
            refresh: () => {},
          },
        },
        { provide: GetUnitService, useValue: unitService },
        { provide: Router, useValue: router },
        {
          provide: ActivatedRoute,
          useValue: {
            queryParams: of({}),
            snapshot: { queryParamMap: convertToParamMap({}) },
          },
        },
      ],
    });
    component = new UnitListComponent(
      TestBed.inject(UnitDiscoveryService),
      jasmine.createSpyObj('SeoService', ['set', 'clear']),
      null!,
      router,
      TestBed.inject(Injector),
      TestBed.inject(NgZone)
    );
  });

  it('does not say that nothing matches when the units cannot load', () => {
    unitService.getUnitsFiltered.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 0 }))
    );
    const page = TestBed.createComponent(UnitListComponent);
    page.detectChanges();
    const text = () => page.nativeElement.textContent;

    expect(text()).not.toContain('No units match');
    expect(text()).not.toContain('0 units');

    unitService.getUnitsFiltered.and.returnValue(of({ units: [], total: 0 }));
    page.nativeElement.querySelector('.no-results-container button').click();
    page.detectChanges();
    expect(text()).toContain('No units match');
  });

  it('offers sorts to pick from, with nowhere to type one', () => {
    const page = TestBed.createComponent(UnitListComponent);
    page.detectChanges();
    const sortBox: HTMLElement =
      page.nativeElement.querySelector('#sortByDropdown');

    expect(sortBox.querySelector('[role="combobox"]')).not.toBeNull();
    expect(sortBox.querySelector('input')).toBeNull();
  });

  it('lists each period once under a heading, the usual semesters first', () => {
    const page = TestBed.createComponent(UnitListComponent);
    page.detectChanges();
    page.nativeElement
      .querySelector('p-multiselect[arialabel="Semester"] .p-multiselect')
      .click();
    page.detectChanges();
    const names = (selector: string) =>
      Array.from(
        document.querySelectorAll(`.p-multiselect-panel ${selector}`)
      ).map((el) => el.textContent!.trim());
    const periods = names('.p-multiselect-item');
    const headings = names('.p-multiselect-item-group');
    page.destroy();

    expect(headings.slice(0, 2)).toEqual(['Common', 'Research']);
    expect(periods.slice(0, 2)).toEqual(['First semester', 'Second semester']);
    expect(periods).toContain('Monash Indonesia term 1');
    expect(new Set(periods).size).toBe(periods.length);
  });

  describe('scrolling', () => {
    const card = (n: number) =>
      ({ unitCode: `fit${n}`, reviews: [], avgOverallRating: 0 }) as never;
    let asked: { offset: number; limit: number }[];

    beforeEach(() => {
      asked = [];
      unitService.getUnitsFiltered.and.callFake(({ offset, limit }) => {
        asked.push({ offset, limit });
        const units = Array.from({ length: limit }, (_, i) => card(offset + i));
        return of({ units, total: 1000 });
      });
    });

    const draw = () => {
      const page = TestBed.createComponent(UnitListComponent);
      page.detectChanges();
      return page;
    };
    const button = (page: ReturnType<typeof draw>) =>
      page.nativeElement.querySelector('.more') as HTMLButtonElement | null;

    it('loads the next units below the ones shown, then leaves it to a button', () => {
      const page = draw();
      const { discovery } = page.componentInstance;
      for (let i = 0; i < 10; i++) discovery.loadMore();
      page.detectChanges();

      expect(asked.map(({ offset }) => offset)).toEqual([0, 24, 48, 72, 96]);
      expect(discovery.filteredUnits.length).toBe(120);
      expect(new Set(discovery.filteredUnits).size).toBe(120);

      button(page)!.click();
      page.detectChanges();
      expect(discovery.filteredUnits.length).toBe(144);
      expect(button(page)).toBeNull();
    });

    describe('with two changes in one call of the observer', () => {
      const pages = (...near: boolean[]) => {
        let report!: IntersectionObserverCallback;
        spyOn(window, 'IntersectionObserver').and.callFake(function (
          callback: IntersectionObserverCallback
        ) {
          report = callback;
          return { observe: () => {}, disconnect: () => {} };
        } as never);
        draw();
        report(
          near.map((isIntersecting) => ({ isIntersecting })) as never,
          null!
        );
        return asked.map(({ offset }) => offset);
      };

      it('loads more if the end came near last', () => {
        expect(pages(false, true)).toEqual([0, 24]);
      });

      it('waits if the end went away last', () => {
        expect(pages(true, false)).toEqual([0]);
      });
    });

    it('starts over when a filter changes', () => {
      const { discovery } = draw().componentInstance;
      discovery.loadMore();
      discovery.togglePick('selectedLevels', '1');

      expect(asked.at(-1)).toEqual({ offset: 0, limit: 24 });
      expect(discovery.filteredUnits.length).toBe(24);
    });

    it('goes back to where it was left, and starts anew from a link', () => {
      const left = draw();
      left.componentInstance.discovery.loadMore();
      left.detectChanges();
      events.next(new NavigationStart(2, '/unit/fit30', 'imperative'));
      const { place } = history.state;
      left.destroy();
      expect(place).toEqual(
        jasmine.objectContaining({ shown: 48, unit: 'fit30', opened: true })
      );

      router.getCurrentNavigation.and.returnValue({
        extras: { state: { place } },
      } as never);
      draw();
      expect(asked.at(-1)).toEqual({ offset: 0, limit: 48 });

      router.getCurrentNavigation.and.returnValue({ extras: {} } as never);
      draw();
      expect(asked.at(-1)).toEqual({ offset: 0, limit: 24 });
    });

    it('scrolls to the unit it was left at, after the router scrolled up', () => {
      const place = { shown: 48, unit: 'fit30', top: 100, opened: false };
      history.replaceState({ place }, '');
      router.getCurrentNavigation.and.returnValue({
        extras: { state: { place } },
      } as never);
      const scrollBy = spyOn<any>(window, 'scrollBy');
      const page = draw();
      expect(scrollBy).not.toHaveBeenCalled();

      const top = page.nativeElement
        .querySelector('[data-unit="fit30"]')
        .getBoundingClientRect().top;
      events.next(
        new Scroll(new NavigationEnd(1, '/list', '/list'), [0, 0], null)
      );
      page.detectChanges();
      TestBed.inject(ApplicationRef).tick();
      expect(scrollBy).toHaveBeenCalledOnceWith({
        top: top - 100,
        behavior: 'instant',
      });
    });

    it('keeps the place it returns to when left before the units are in', () => {
      const place = { shown: 48, unit: 'fit30', top: 100, opened: true };
      history.replaceState({ place }, '');
      unitService.getUnitsFiltered.and.returnValue(NEVER);
      draw();
      events.next(new NavigationStart(2, '/about', 'imperative'));
      expect(history.state).toEqual({ place });
    });

    it('keeps the last unit when left from the footer, below every card', () => {
      draw();
      spyOnProperty(window, 'scrollY').and.returnValue(5000);
      spyOn(Element.prototype, 'getBoundingClientRect').and.returnValue(
        new DOMRect(0, -300, 300, 240)
      );
      events.next(new NavigationStart(2, '/privacy', 'imperative'));

      expect(history.state.place).toEqual({
        shown: 24,
        unit: 'fit23',
        top: -300,
        opened: false,
      });
    });

    it('leaves the entry of another page alone when going back to it', () => {
      history.replaceState({ other: true }, '');
      draw();
      events.next(new NavigationStart(2, '/about', 'popstate'));
      expect(history.state).toEqual({ other: true });
    });

    it('slides to the top when a filter changes further down', () => {
      const navbar = document.body.appendChild(document.createElement('nav'));
      navbar.className = 'navbar';
      const animate = spyOn(navbar, 'animate');
      const results = document.body.appendChild(document.createElement('div'));
      results.className = 'results';
      spyOn(results, 'getBoundingClientRect').and.returnValue(
        new DOMRect(0, -500, 10, 10)
      );
      spyOnProperty(window, 'scrollY').and.returnValues(500, 0);
      const scrollTo = spyOn<any>(window, 'scrollTo');

      component.ngOnInit();
      component.discovery.togglePick('selectedLevels', '1');
      component.ngOnDestroy();
      navbar.remove();
      results.remove();

      expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
      expect(animate).toHaveBeenCalledWith(
        [{ transform: 'translateY(-500px)' }, { transform: 'none' }],
        jasmine.objectContaining({ duration: 400 })
      );
    });
  });
});
