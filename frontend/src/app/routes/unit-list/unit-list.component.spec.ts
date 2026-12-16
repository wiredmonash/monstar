import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationRef, Injector } from '@angular/core';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  Params,
  Router,
} from '@angular/router';
import { GetUnitService } from '@services/api/get-unit.service';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { IUnit } from 'app/shared/models/v2/unit.schema';
import { UnitListComponent } from './unit-list.component';

describe('UnitListComponent', () => {
  let unitService: jasmine.SpyObj<GetUnitService>;
  let router: jasmine.SpyObj<Router>;
  let component: UnitListComponent;
  let queryParams: BehaviorSubject<Params>;

  beforeEach(() => {
    unitService = jasmine.createSpyObj<GetUnitService>('GetUnitService', [
      'getUnitsFiltered',
    ]);
    unitService.getUnitsFiltered.and.returnValue(of({ units: [], total: 100 }));
    router = jasmine.createSpyObj<Router>('Router', [
      'navigate',
      'getCurrentNavigation',
    ]);
    localStorage.clear();
    queryParams = new BehaviorSubject<Params>({});
    component = new UnitListComponent(
      unitService,
      jasmine.createSpyObj('SeoService', ['set']),
      null!,
      {
        queryParams,
        snapshot: { queryParamMap: convertToParamMap({ page: '3' }) },
      } as unknown as ActivatedRoute,
      router,
      TestBed.inject(Injector)
    );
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

  it('writes a typed search and the filters to the URL in one navigation', fakeAsync(() => {
    component.ngOnInit();
    component.filterData.selectedLevels = ['1'];
    component.filterData.search = 'fit1';
    component.onSearchInput();
    tick(400);

    expect(router.navigate).toHaveBeenCalledOnceWith(
      [],
      jasmine.objectContaining({
        queryParams: jasmine.objectContaining({ search: 'fit1', level: ['1'] }),
        replaceUrl: false,
      })
    );
  }));

  it('keeps the history entry when only a filter changes', () => {
    component.filterData.selectedLevels = ['1'];
    component.filterUnits();

    expect(router.navigate.calls.mostRecent().args[1]?.replaceUrl).toBeTrue();
  });

  it('fetches again when Back removes the search from the URL', () => {
    queryParams.next({ search: 'fit1' });
    component.ngOnInit();
    unitService.getUnitsFiltered.calls.reset();

    queryParams.next({});

    expect(component.filterData.search).toBe('');
    expect(unitService.getUnitsFiltered).toHaveBeenCalledTimes(1);
  });

  it('empties the list when nothing matches', () => {
    component.filteredUnits = [{ unitCode: 'fit1045' } as IUnit];
    unitService.getUnitsFiltered.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 404 }))
    );

    component.fetchPaginatedUnits();

    expect(component.filteredUnits).toEqual([]);
    expect(component.totalRecords).toBe(0);
  });
});
