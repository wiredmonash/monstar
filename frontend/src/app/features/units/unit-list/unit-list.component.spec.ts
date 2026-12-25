import { ApplicationRef, Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { GetUnitService } from '../get-unit.service';
import { NEVER, of } from 'rxjs';
import { UnitDiscoveryService } from './unit-discovery.service';
import { UnitIndexService } from './unit-index.service';
import { UnitListComponent } from './unit-list.component';

describe('UnitListComponent', () => {
  let unitService: jasmine.SpyObj<GetUnitService>;
  let router: jasmine.SpyObj<Router>;
  let component: UnitListComponent;

  beforeEach(() => {
    unitService = jasmine.createSpyObj<GetUnitService>('GetUnitService', [
      'getUnitsFiltered',
    ]);
    unitService.getUnitsFiltered.and.returnValue(of({ units: [], total: 100 }));
    router = jasmine.createSpyObj<Router>(
      'Router',
      ['navigate', 'getCurrentNavigation'],
      { events: NEVER }
    );
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        UnitDiscoveryService,
        {
          provide: UnitIndexService,
          useValue: {
            changed$: NEVER,
            find: () => undefined,
            reviewedIn: () => undefined,
            refresh: () => {},
          },
        },
        { provide: GetUnitService, useValue: unitService },
        { provide: Router, useValue: router },
        {
          provide: ActivatedRoute,
          useValue: {
            queryParams: of({}),
            snapshot: { queryParamMap: convertToParamMap({ page: '3' }) },
          },
        },
      ],
    });
    component = new UnitListComponent(
      TestBed.inject(UnitDiscoveryService),
      jasmine.createSpyObj('SeoService', ['set']),
      null!,
      router,
      TestBed.inject(Injector)
    );
  });

  it('offers sorts to pick from, with nowhere to type one', () => {
    const page = TestBed.createComponent(UnitListComponent);
    page.detectChanges();
    const sortBox: HTMLElement =
      page.nativeElement.querySelector('#sortByDropdown');

    expect(sortBox.querySelector('[role="combobox"]')).not.toBeNull();
    expect(sortBox.querySelector('input')).toBeNull();
  });

  it('shortens the faculties to codes on small screens, not for screen readers', () => {
    const page = TestBed.createComponent(UnitListComponent);
    page.detectChanges();
    const tiles: HTMLElement[] = Array.from(
      page.nativeElement.querySelectorAll('.tile')
    );
    const frame = window.frameElement as HTMLElement;
    const shownAt = (width: string) => {
      frame.style.width = width;
      return tiles.map((tile) =>
        Array.from(tile.querySelectorAll('span'))
          .filter((span) => span.offsetWidth > 1)
          .map((span) => span.innerText)
          .join()
      );
    };
    const phone = shownAt('390px');
    const read = tiles[7].innerText.split(/\s*\n\s*/);
    const desktop = shownAt('1440px');
    frame.style.width = '';

    expect(phone.join()).toBe(
      'MADA,Arts,BusEco,Edu,Eng,FIT,Law,MNHS,Pharm,Sci'
    );
    expect(desktop[5]).toBe('Information Technology');
    expect(read).toEqual(['Medicine, Nursing & Health', 'MNHS']);
  });

  it('counts the units with reviews on each tile, none included', () => {
    const page = TestBed.createComponent(UnitListComponent);
    page.detectChanges();
    const tile = (n: number): HTMLElement =>
      page.nativeElement.querySelectorAll('.tile')[n];
    const said = (n: number) => tile(n).textContent!.replace(/\s+/g, ' ');
    // Not known yet
    expect(said(5)).not.toContain('reviews');

    const counts: Record<string, number> = { Law: 1, Science: 0 };
    TestBed.inject(UnitIndexService).reviewedIn = (faculty) =>
      counts[faculty] ?? 42;
    page.detectChanges();

    expect(said(5)).toMatch(/42 ?units with reviews/);
    expect(said(6)).toMatch(/1 ?unit with reviews/);
    expect(said(9)).toMatch(/0 ?units with reviews/);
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

  it('fetches the first page again after visiting page 2', () => {
    const offsets: number[] = [];
    unitService.getUnitsFiltered.and.callFake((filters) => {
      offsets.push(filters.offset);
      return of({ units: [], total: 100 });
    });

    component.onPageChange({ first: 24, rows: 24 });
    component.onPageChange({ first: 0, rows: 24 });

    expect(offsets).toEqual([24, 0]);
  });

  it('opens on the page named in the URL', () => {
    component.ngOnInit();

    expect(unitService.getUnitsFiltered).toHaveBeenCalledWith(
      jasmine.objectContaining({ offset: 48, limit: 24 })
    );
  });

  it('writes the page to the URL after a page change', () => {
    component.onPageChange({ first: 48, rows: 24 });
    TestBed.inject(ApplicationRef).tick();

    expect(router.navigate.calls.mostRecent().args[1]?.queryParams).toEqual(
      jasmine.objectContaining({ page: 3 })
    );
  });

  it('slides back to the top once the page change has rendered', () => {
    const navbar = document.body.appendChild(document.createElement('nav'));
    navbar.className = 'navbar';
    const animate = spyOn(navbar, 'animate');
    spyOnProperty(window, 'scrollY').and.returnValues(500, 0);
    const scrollTo = spyOn<any>(window, 'scrollTo');

    component.onPageChange({ first: 24, rows: 24 });
    expect(scrollTo).not.toHaveBeenCalled();
    TestBed.inject(ApplicationRef).tick();
    navbar.remove();

    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
    expect(animate).toHaveBeenCalledWith(
      [{ transform: 'translateY(-500px)' }, { transform: 'none' }],
      jasmine.objectContaining({ duration: 400 })
    );
  });
});
