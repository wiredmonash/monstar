import { Location } from '@angular/common';
import { HttpRequest, provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Component, inject } from '@angular/core';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Subject } from 'rxjs';
import { UnitDiscoveryService } from './unit-discovery.service';
import { UnitIndexService } from './unit-index.service';

@Component({
  standalone: true,
  template: '',
  providers: [UnitDiscoveryService],
})
class ListPage {
  discovery = inject(UnitDiscoveryService);
}

@Component({ standalone: true, template: '' })
class OtherPage {}

const toFilter = (req: HttpRequest<unknown>) =>
  req.url.endsWith('/units/filter');

const units = (...codes: string[]) => ({
  units: codes.map((unitCode) => ({ unitCode })),
  total: codes.length,
});

describe('UnitDiscoveryService', () => {
  let http: HttpTestingController;
  let location: Location;
  let harness: RouterTestingHarness;
  let discovery: UnitDiscoveryService;
  let index: {
    isReady: boolean;
    isCached: boolean;
    changed$: Subject<void>;
    find: jasmine.Spy;
    open: () => Promise<void>;
    refresh: () => void;
  };

  beforeEach(async () => {
    localStorage.clear();
    // Nothing downloaded yet, so the backend answers
    index = {
      isReady: false,
      isCached: false,
      changed$: new Subject(),
      find: jasmine.createSpy('find').and.returnValue(undefined),
      open: async () => {},
      refresh: () => {},
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: UnitIndexService, useValue: index },
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'list', component: ListPage },
          {
            path: 'slow',
            loadComponent: () =>
              new Promise<typeof OtherPage>((resolve) =>
                setTimeout(() => resolve(OtherPage), 1000)
              ),
          },
          { path: '**', component: OtherPage },
        ]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    location = TestBed.inject(Location);
    // The app does this when it boots. Back and forward do nothing without it
    TestBed.inject(Router).setUpLocationChangeListener();
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => http.verify());

  /** Opens the list at a URL, as the page does. */
  function open(url: string) {
    harness.navigateByUrl(url, ListPage).then((page) => {
      discovery = page.discovery;
      discovery.start();
    });
    tick();
  }

  /** Answers the one request waiting and returns the query it carried. */
  function answer(...codes: string[]) {
    const sent = http.expectOne(toFilter);
    sent.flush(units(...codes));
    return sent.request.params;
  }

  function type(search: string) {
    discovery.filterData.search = search;
    discovery.onSearchInput();
  }

  const shown = () => discovery.filteredUnits.map((unit) => unit.unitCode);

  it('opens on the choices saved on this device', fakeAsync(() => {
    localStorage.setItem('sortBy', 'Alphabetic');
    localStorage.setItem('rowsPerPage', '48');
    localStorage.setItem('selectedFaculty', '["Law"]');
    localStorage.setItem('selectedSemesters', '["First semester"]');
    localStorage.setItem('selectedCampuses', '["Clayton"]');

    open('/list?search=fit&page=2');

    const query = answer('fit1008');
    expect(query.get('search')).toBe('fit');
    expect(query.get('sort')).toBe('Alphabetic');
    expect(query.get('limit')).toBe('48');
    expect(query.get('offset')).toBe('48');
    expect(query.getAll('faculty')).toEqual(['Law']);
    expect(query.getAll('semesters')).toEqual(['First semester']);
    expect(query.getAll('campuses')).toEqual(['Clayton']);
    expect(shown()).toEqual(['fit1008']);
  }));

  it('opens on the filters in the URL over the saved ones', fakeAsync(() => {
    localStorage.setItem('sortBy', 'Alphabetic');
    localStorage.setItem('selectedFaculty', '["Law"]');
    localStorage.setItem('selectedCampuses', '["Clayton"]');

    open(
      '/list?faculty=Arts&faculty=Science&level=2&reviews=no&offered=yes&sort=Lowest%20Overall'
    );

    const query = answer();
    expect(query.getAll('faculty')).toEqual(['Arts', 'Science']);
    expect(query.getAll('level')).toEqual(['2']);
    expect(query.getAll('campuses')).toBeNull();
    expect(query.get('showReviewed')).toBe('false');
    expect(query.get('showUnreviewed')).toBe('true');
    expect(query.get('hideNoOfferings')).toBe('true');
    expect(query.get('sort')).toBe('Lowest Overall');
  }));

  for (const bad of ['', 'abc']) {
    it(`ignores a saved sort of "${bad}"`, fakeAsync(() => {
      localStorage.setItem('sortBy', bad);

      open('/list');

      expect(answer().get('sort')).toBe('Most Reviews');
    }));

    it(`ignores a sort of "${bad}" in the URL and repairs it on the next filter`, fakeAsync(() => {
      localStorage.setItem('sortBy', 'Alphabetic');

      open(`/list?sort=${bad}`);
      expect(answer().get('sort')).toBe('Alphabetic');

      discovery.togglePick('selectedFaculties', 'Law');
      tick();
      expect(answer().get('sort')).toBe('Alphabetic');
      expect(location.path()).toBe('/list?sort=Alphabetic&faculty=Law');
    }));
  }

  it('searches once typing pauses, in a history entry of its own', fakeAsync(() => {
    open('/list?page=3');
    answer();

    type('fi');
    tick(399);
    type('fit');
    tick(399);
    http.expectNone(toFilter);
    tick(1);

    const query = answer('fit1008');
    expect(query.get('search')).toBe('fit');
    expect(query.get('offset')).toBe('0');
    expect(shown()).toEqual(['fit1008']);
    expect(location.path()).toBe('/list?search=fit&sort=Most%20Reviews');

    location.back();
    tick();
    answer();
    expect(location.path()).toBe('/list?page=3');
  }));

  it('searches only once when asked to before typing pauses', fakeAsync(() => {
    open('/list');
    answer();

    type('fit');
    discovery.filterUnits();
    tick();

    expect(answer('fit1008').get('search')).toBe('fit');
    expect(location.path()).toBe('/list?search=fit&sort=Most%20Reviews');
    tick(400);
    http.expectNone(toFilter);
    expect(discovery.filterData.search).toBe('fit');
  }));

  it('fetches every unit again when the search is cleared by typing', fakeAsync(() => {
    open('/list?search=fit');
    answer('fit1008');

    type('');
    tick(400);

    expect(answer('acb1120', 'fit1008').get('search')).toBe('');
    expect(shown()).toEqual(['acb1120', 'fit1008']);
    expect(discovery.filterData.search).toBe('');
    expect(location.path()).toBe('/list?sort=Most%20Reviews');
  }));

  it('returns to the list before the search when going back', fakeAsync(() => {
    open('/list?level=2&page=3');
    answer();
    type('fit');
    tick(400);
    answer('fit1008');
    discovery.clearFilters();
    tick();
    answer('fit1008', 'fit2004');

    location.back();
    tick();

    const query = answer('acb2420', 'fit2004');
    expect(query.get('search')).toBe('');
    expect(query.getAll('level')).toEqual(['2']);
    expect(query.get('offset')).toBe('48');
    expect(discovery.filterData.search).toBe('');
    expect(shown()).toEqual(['acb2420', 'fit2004']);

    type('fit');
    tick(400);
    expect(answer().get('search')).toBe('fit');
  }));

  it('saves a filter and fetches its first page, in the same history entry', fakeAsync(() => {
    open('/list?page=3');
    answer();

    discovery.togglePick('selectedFaculties', 'Law');
    tick();

    const query = answer('law1111');
    expect(query.getAll('faculty')).toEqual(['Law']);
    expect(query.get('offset')).toBe('0');
    expect(discovery.hasFilters).toBeTrue();
    expect(localStorage.getItem('selectedFaculty')).toBe('["Law"]');
    expect(location.path()).toBe('/list?faculty=Law&sort=Most%20Reviews');

    discovery.clearFilters();
    tick();

    expect(answer().getAll('faculty')).toBeNull();
    expect(discovery.hasFilters).toBeFalse();
    expect(localStorage.getItem('selectedFaculty')).toBe('[]');
    expect(location.path()).toBe('/list?sort=Most%20Reviews');

    location.back();
    tick();
    expect(location.path()).toBe('');
  }));

  it('saves the sort and keeps the page and a half-typed search', fakeAsync(() => {
    open('/list?page=3');
    answer();

    type('fi');
    discovery.filterData.sort = 'Alphabetic';
    discovery.onSortByChange();
    tick();

    const query = answer();
    expect(query.get('sort')).toBe('Alphabetic');
    expect(query.get('offset')).toBe('48');
    expect(localStorage.getItem('sortBy')).toBe('Alphabetic');
    expect(location.path()).toBe('/list?page=3&sort=Alphabetic');
    expect(discovery.filterData.search).toBe('fi');

    tick(400);
    expect(answer().get('offset')).toBe('0');
    expect(location.path()).toBe('/list?sort=Alphabetic&search=fi');
  }));

  it('changes page, leaving the URL until it is asked to sync', fakeAsync(() => {
    open('/list');
    answer();

    discovery.changePage({ first: 96, rows: 48 });
    tick();

    const query = answer();
    expect(query.get('offset')).toBe('96');
    expect(query.get('limit')).toBe('48');
    expect(localStorage.getItem('rowsPerPage')).toBe('48');
    expect(location.path()).toBe('/list');

    discovery.syncUrl();
    tick();
    expect(location.path()).toBe('/list?sort=Most%20Reviews&page=3');
  }));

  it('keeps the newest units when an older response arrives late', fakeAsync(() => {
    open('/list');
    answer();
    const arrivals: string[][] = [];
    discovery.loaded$.subscribe(() => arrivals.push(shown()));

    discovery.togglePick('selectedLevels', '1');
    discovery.togglePick('selectedLevels', '2');
    tick();

    const [older, newer] = http.match(toFilter);
    newer.flush(units('fit2004'));
    if (!older.cancelled) older.flush(units('fit1008'));

    expect(arrivals).toEqual([['fit2004']]);
    expect(shown()).toEqual(['fit2004']);
    expect(discovery.loading).toBeFalse();
  }));

  it('shows no units when the backend finds none', fakeAsync(() => {
    open('/list');
    answer('fit1008');

    type('zzz');
    tick(400);
    http
      .expectOne(toFilter)
      .flush(
        { error: 'No units match the given query' },
        { status: 404, statusText: 'Not Found' }
      );

    expect(shown()).toEqual([]);
    expect(discovery.totalRecords).toBe(0);
    expect(discovery.loading).toBeFalse();
  }));

  it('drops a search still waiting when the page closes', fakeAsync(() => {
    open('/list');
    answer();

    type('fit');
    harness.navigateByUrl('/unit/fit1008');
    tick(400);

    http.expectNone(toFilter);
    expect(location.path()).toBe('/unit/fit1008');
  }));

  it('lets a page that is still downloading open over a waiting search', fakeAsync(() => {
    open('/list');
    answer();

    type('fit');
    harness.navigateByUrl('/slow');
    tick(400);
    http.expectNone(toFilter);
    tick(600);

    expect(location.path()).toBe('/slow');
  }));

  describe('once the index is on this device', () => {
    const arrive = (...codes: string[]) => {
      index.isReady = true;
      index.find.and.returnValue({ ...units(...codes), close: false });
    };

    it('answers from it when it arrives, in place of the backend', fakeAsync(() => {
      open('/list');
      arrive('fit1008');
      index.changed$.next();

      expect(http.expectOne(toFilter).cancelled).toBeTrue();
      expect(shown()).toEqual(['fit1008']);
      expect(discovery.loading).toBeFalse();
    }));

    it('opens on an earlier visit’s copy without asking the backend', fakeAsync(() => {
      index.isCached = true;
      index.open = async () => arrive('fit1008');
      open('/list');

      http.expectNone(toFilter);
      expect(shown()).toEqual(['fit1008']);
    }));

    it('asks the backend when the copy takes long to open', fakeAsync(() => {
      index.isCached = true;
      index.open = () => new Promise(() => {});
      open('/list');
      http.expectNone(toFilter);

      tick(500);
      answer('fit1008');
      expect(shown()).toEqual(['fit1008']);
    }));

    it('shows a copy that took long to open without waiting for the backend', fakeAsync(() => {
      let opened = () => {};
      index.isCached = true;
      index.open = () => new Promise((resolve) => (opened = resolve));
      open('/list');
      tick(500);
      const asked = http.expectOne(toFilter);
      arrive('fit2004');
      opened();
      tick();

      expect(asked.cancelled).toBeTrue();
      expect(shown()).toEqual(['fit2004']);
      expect(discovery.loading).toBeFalse();
    }));

    it('keeps what was typed while the copy opened', fakeAsync(() => {
      let opened = () => {};
      index.isCached = true;
      index.open = () => new Promise((resolve) => (opened = resolve));
      open('/list');
      type('fit');
      arrive('fit2004');
      opened();
      tick();

      expect(discovery.filterData.search).toBe('fit');
      expect(shown()).toEqual(['fit2004']);
      tick(400);
      expect(location.path()).toBe('/list?search=fit&sort=Most%20Reviews');
    }));

    it('shows the first page of a search typed before it arrived', fakeAsync(() => {
      open('/list?page=3');
      answer();
      type('fit');
      expect(discovery.filterData.offset).toBe(48);

      arrive('fit2004');
      index.changed$.next();
      expect(index.find.calls.mostRecent().args[0].offset).toBe(0);
      tick(400);
      expect(location.path()).toBe('/list?search=fit&sort=Most%20Reviews');
    }));

    it('goes back to a search whose card was clicked at once', fakeAsync(() => {
      arrive('fit2004');
      open('/list');
      type('fit2004');
      harness.navigateByUrl('/unit/fit2004');
      tick(400);
      expect(location.path()).toBe('/unit/fit2004');

      location.back();
      tick();
      expect(location.path()).toBe('/list?search=fit2004&sort=Most%20Reviews');
    }));

    it('answers each key, and writes the URL after a pause', fakeAsync(() => {
      arrive('fit1008');
      open('/list?page=3');
      arrive('fit2004');
      type('fit');

      expect(shown()).toEqual(['fit2004']);
      expect(discovery.filterData.offset).toBe(0);
      expect(location.path()).toBe('/list?page=3');

      tick(400);
      expect(location.path()).toBe('/list?search=fit&sort=Most%20Reviews');
    }));
  });
});
