import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationRef, Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { GetUnitService } from '../get-unit.service';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { UnitDiscoveryService } from './unit-discovery.service';
import { UnitListComponent } from './unit-list.component';

describe('UnitListComponent', () => {
  let unitService: jasmine.SpyObj<GetUnitService>;
  let navigate: jasmine.Spy<Router['navigate']>;
  let component: UnitListComponent;

  beforeEach(() => {
    unitService = jasmine.createSpyObj<GetUnitService>('GetUnitService', [
      'getUnitsFiltered',
      'getReviewedPerFaculty',
    ]);
    unitService.getUnitsFiltered.and.returnValue(of({ units: [], total: 100 }));
    unitService.getReviewedPerFaculty.and.returnValue(NEVER);
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        UnitDiscoveryService,
        { provide: GetUnitService, useValue: unitService },
        {
          provide: ActivatedRoute,
          useValue: {
            queryParams: of({}),
            snapshot: { queryParamMap: convertToParamMap({ page: '3' }) },
          },
        },
      ],
    });
    navigate = spyOn(TestBed.inject(Router), 'navigate');
    component = new UnitListComponent(
      TestBed.inject(UnitDiscoveryService),
      jasmine.createSpyObj('SeoService', ['set']),
      null!,
      TestBed.inject(Router),
      TestBed.inject(Injector)
    );
  });

  it('offers to try again when the units cannot load', () => {
    unitService.getUnitsFiltered.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 500 }))
    );
    const page = TestBed.createComponent(UnitListComponent);
    page.detectChanges();
    const text = () => page.nativeElement.textContent;

    expect(text()).toContain('Could not load the units');
    expect(text()).not.toContain('No units match');
    expect(text()).not.toContain('0 units');

    unitService.getUnitsFiltered.and.returnValue(of({ units: [], total: 0 }));
    page.nativeElement.querySelector('.no-results-container button').click();
    page.detectChanges();

    expect(text()).not.toContain('Could not load the units');
    expect(text()).toContain('No units match');
  });

  it('opens and closes the sort box with Ctrl+F', async () => {
    const page = TestBed.createComponent(UnitListComponent);
    page.autoDetectChanges();
    await page.whenStable();
    const find = async () => {
      const event = new KeyboardEvent('keydown', {
        key: 'f',
        ctrlKey: true,
        cancelable: true,
      });
      window.dispatchEvent(event);
      await page.whenStable();
      expect(event.defaultPrevented).toBeTrue();
    };

    await find();
    expect(document.activeElement!.role).toBe('option');
    expect(document.activeElement!.textContent!.trim()).toBe('Most Reviews');
    await find();
    expect(document.querySelector('[role="listbox"]')).toBeNull();
    expect(document.activeElement!.closest('#sortByDropdown')).not.toBeNull();
  });

  it('offers sorts to pick from, with nowhere to type one', () => {
    const page = TestBed.createComponent(UnitListComponent);
    page.detectChanges();
    const sortBox: HTMLElement =
      page.nativeElement.querySelector('#sortByDropdown');

    expect(
      sortBox.querySelector('button[aria-haspopup="listbox"]')
    ).not.toBeNull();
    expect(sortBox.querySelector('input')).toBeNull();
  });

  it('shortens the faculties to codes on small screens, not for screen readers', () => {
    const page = TestBed.createComponent(UnitListComponent);
    page.detectChanges();
    const tiles: HTMLElement[] = Array.from(
      page.nativeElement.querySelectorAll('button.tile')
    );
    const frame = window.frameElement as HTMLElement;
    const shownAt = (width: string) => {
      frame.style.width = width;
      return tiles.map((tile) =>
        Array.from(tile.querySelectorAll('span'))
          .filter((span) => span.offsetWidth > 1 && span.innerText)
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
    const counts = new Subject<Partial<Record<string, number>>>();
    unitService.getReviewedPerFaculty.and.returnValue(counts);
    const page = TestBed.createComponent(UnitListComponent);
    page.detectChanges();
    const said = (tile: number) =>
      page.nativeElement
        .querySelectorAll('button.tile')
        [tile].textContent.replace(/\s+/g, ' ');
    const placeholders = () =>
      page.nativeElement.querySelectorAll('button.tile .p-skeleton').length;
    expect(said(5)).not.toContain('reviews');
    expect(placeholders()).toBe(10);

    counts.next({ 'Information Technology': 42, Law: 1 });
    page.detectChanges();

    expect(placeholders()).toBe(0);
    expect(said(5)).toMatch(/42 ?units with reviews/);
    expect(said(6)).toMatch(/1 ?unit with reviews/);
    expect(said(9)).toMatch(/0 ?units with reviews/);
  });

  it('shows the tiles without numbers when those cannot load', () => {
    unitService.getReviewedPerFaculty.and.returnValue(
      throwError(() => new Error('offline'))
    );
    const page = TestBed.createComponent(UnitListComponent);
    page.detectChanges();

    expect(page.nativeElement.querySelectorAll('button.tile').length).toBe(10);
    expect(page.nativeElement.querySelector('.reviewed')).toBeNull();
  });

  it('keeps a place for every unit of the page while they load', () => {
    localStorage.setItem('rowsPerPage', '48');
    unitService.getUnitsFiltered.and.returnValue(NEVER);
    const page = TestBed.createComponent(UnitListComponent);
    page.detectChanges();

    expect(
      page.nativeElement.querySelectorAll('.unit-card-wrapper p-skeleton')
        .length
    ).toBe(48);
  });

  it('lists each period once under a heading, the usual semesters first', () => {
    const page = TestBed.createComponent(UnitListComponent);
    page.detectChanges();
    page.nativeElement
      .querySelector('app-dropdown[label="Semester"] button')
      .click();
    page.detectChanges();
    const names = (selector: string) =>
      Array.from(document.querySelectorAll(`[role="listbox"] ${selector}`)).map(
        (el) => el.textContent!.trim()
      );
    const periods = names('[role="option"]');
    const headings = names('.heading');
    page.destroy();

    expect(headings.slice(0, 2)).toEqual(['Common', 'Research']);
    expect(periods.slice(0, 2)).toEqual(['First semester', 'Second semester']);
    expect(periods).toContain('Monash Indonesia term 1');
    expect(new Set(periods).size).toBe(periods.length);
  });

  it('has a star sign for each faculty, and lights up the picked one at the top', () => {
    const page = TestBed.createComponent(UnitListComponent);
    page.detectChanges();
    const tiles = page.nativeElement.querySelectorAll('button.tile');
    const signs = () => page.nativeElement.querySelectorAll('.sign');
    const tone = (el: HTMLElement) => el.style.getPropertyValue('--tone');

    expect(signs().length).toBe(tiles.length);
    expect(signs()[0].classList).not.toContain('picked');

    tiles[6].click();
    page.detectChanges();

    expect(signs()[0].classList).toContain('picked');
    expect(tone(signs()[0])).toBe(tone(tiles[6]));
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

    expect(navigate.calls.mostRecent().args[1]?.queryParams).toEqual(
      jasmine.objectContaining({ page: 3 })
    );
  });

  it('slides back to the top once the page change has rendered', () => {
    const navbar = document.body.appendChild(document.createElement('nav'));
    navbar.className = 'navbar';
    const animate = spyOn(navbar, 'animate');
    spyOnProperty(window, 'scrollY').and.returnValues(500, 0);
    const page: { scrollTo(options: ScrollToOptions): void } = window;
    const scrollTo = spyOn(page, 'scrollTo');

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
