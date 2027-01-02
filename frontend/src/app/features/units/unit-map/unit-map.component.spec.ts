import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { CUSTOM_ELEMENTS_SCHEMA, NgZone } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { NotFoundComponent } from '@features/info/not-found/not-found.component';
import { NgxGraphModule } from '@swimlane/ngx-graph';
import { from, Subject } from 'rxjs';
import { GetUnitService } from '../get-unit.service';
import { UnitMap } from '../unit-map.model';
import { IUnit } from '../unit.schema';
import { UnitMapComponent } from './unit-map.component';

const unitMap: UnitMap = {
  unit: { unitCode: 'fit1045', name: 'Programming' } as IUnit,
  nodes: [
    { id: 'fit1045', label: 'FIT1045', data: { type: 'current', name: '' } },
    { id: 'fit1008', label: 'FIT1008', data: { type: 'parent', name: '' } },
  ],
  edges: [
    {
      id: 'fit1045-fit1008',
      source: 'fit1045',
      target: 'fit1008',
      data: { type: 'parent' },
    },
  ],
  prerequisiteUnitCodes: [],
  prerequisiteNumReq: 0,
  parentUnitCodes: [' FIT1008'],
};

describe('UnitMapComponent', () => {
  let response: Subject<UnitMap>;
  let harness: RouterTestingHarness;

  const page = () => harness.fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await harness.fixture.whenStable();
    harness.detectChanges();
  };

  beforeEach(async () => {
    response = new Subject();
    TestBed.configureTestingModule({
      imports: [NoopAnimationsModule],
      providers: [
        provideRouter([
          { path: 'map/:unitcode', component: UnitMapComponent },
          { path: '**', component: NotFoundComponent },
        ]),
        {
          provide: GetUnitService,
          useValue: { getUnitMap: () => response },
        },
      ],
    });
    TestBed.overrideComponent(UnitMapComponent, {
      remove: { imports: [NgxGraphModule] },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    harness = await RouterTestingHarness.create('/map/fit1045');
  });

  it('shows the overlay until the map arrives', async () => {
    expect(page().querySelector('.loading-overlay .pi-spinner')).not.toBeNull();
    expect(page().querySelector('.toolbar-container')).toBeNull();

    TestBed.inject(NgZone).run(() => response.next(unitMap));
    await settle();

    expect(page().querySelector('.loading-overlay')).toBeNull();
    expect(page().querySelector('.toolbar-container')).not.toBeNull();
  });

  it('shows the 404 page for an unknown code and keeps the address', async () => {
    response.error(new HttpErrorResponse({ status: 404 }));
    await settle();

    expect(page().textContent).toContain('404 Not Found');
    expect(TestBed.inject(Location).path()).toBe('/map/fit1045');
  });

  it('swaps the spinner for a message for any other failure', async () => {
    response.error(new HttpErrorResponse({ status: 500 }));
    await settle();

    expect(page().querySelector('.pi-spinner')).toBeNull();
    expect(page().textContent).toContain('This map could not be loaded');
  });

  it('takes only the unit code from an address with more behind it', async () => {
    const getUnitMap = spyOn(
      TestBed.inject(GetUnitService),
      'getUnitMap'
    ).and.callThrough();

    for (const url of ['/map/fit2004?fbclid=abc', '/map/fit2004#top']) {
      await harness.navigateByUrl('/elsewhere');
      await harness.navigateByUrl(url);
      expect(getUnitMap.calls.mostRecent().args).toEqual(['fit2004']);
    }
  });

  it('ignores an answer that comes after leaving the page', async () => {
    await harness.navigateByUrl('/elsewhere');
    response.error(new HttpErrorResponse({ status: 404 }));
    await settle();

    expect(TestBed.inject(Location).path()).toBe('/elsewhere');
    expect(response.observed).toBeFalse();
  });
});

describe('UnitMapComponent with its graph', () => {
  it('moves the graph out of the corner when the map arrives before the graph is ready', async () => {
    TestBed.configureTestingModule({
      imports: [NoopAnimationsModule],
      providers: [
        provideRouter([{ path: 'map/:unitcode', component: UnitMapComponent }]),
        {
          provide: GetUnitService,
          useValue: { getUnitMap: () => from(Promise.resolve(unitMap)) },
        },
      ],
    });
    const harness = await RouterTestingHarness.create('/map/fit1045');
    await harness.fixture.whenStable();
    harness.detectChanges();

    const graph =
      harness.routeNativeElement!.querySelector<SVGGElement>('.graph')!;
    const { e: x, f: y } = graph.transform.baseVal.getItem(0).matrix;
    expect([x, y]).not.toEqual([0, 0]);
  });
});
