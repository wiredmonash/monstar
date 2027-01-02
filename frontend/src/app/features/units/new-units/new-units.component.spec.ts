import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ViewportService, ViewportType } from '@shared/viewport.service';
import { routes } from '../../../app.routes';
import { INewUnit } from '../unit.schema';

describe('NewUnitsComponent', () => {
  const YEAR = new Date().getFullYear();
  const viewport = signal<ViewportType>('desktop');
  let harness: RouterTestingHarness;
  let http: HttpTestingController;

  const unit = (
    unitCode: string,
    period: string,
    more: Partial<INewUnit> = {}
  ): INewUnit => ({
    unitCode,
    name: `Unit ${unitCode}`,
    level: Number(unitCode[3]),
    school: 'Faculty of Arts',
    newIn: YEAR,
    offerings: [{ location: 'Clayton', period }],
    ...more,
  });
  const UNITS = [
    unit('ats1000', 'First semester'),
    unit('law4575', 'Second semester', { name: 'Outer space law' }),
    unit('law5575', 'Second semester', { name: 'Outer space law' }),
    unit('nut3009', '', {
      offerings: [{ location: 'Prato', period: 'Winter semester' }],
    }),
  ];

  const TAKE_TWO = unit('fit3234', 'First semester', {
    newIn: null,
    name: 'Data structures and algorithms 2',
    school: 'Faculty of Information Technology',
    tookOver: { year: YEAR, from: ['fit2004'] },
    offerings: [
      { location: 'Clayton', period: 'First semester' },
      { location: 'Malaysia', period: 'Second semester' },
    ],
  });

  const page = () => harness.routeNativeElement as HTMLElement;
  const texts = (selector: string) =>
    Array.from(page().querySelectorAll(selector), (element) =>
      element.textContent?.replace(/\s+/g, ' ').trim()
    );
  const press = (selector: string, text = '') => {
    Array.from(document.querySelectorAll<HTMLElement>(selector))
      .find((element) => element.textContent?.includes(text))
      ?.click();
    harness.detectChanges();
  };
  const answer = (units: INewUnit[]) => {
    http.expectOne((req) => req.url.endsWith('/units/new')).flush(units);
    harness.detectChanges();
  };
  const open = async (units = UNITS) => {
    harness = await RouterTestingHarness.create('/new-units');
    answer(units);
  };
  const pickCampus = (campus: string) => {
    press('header app-dropdown button');
    press('[role="option"]', campus);
  };

  beforeEach(() => {
    viewport.set('desktop');
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ViewportService, useValue: { type: viewport } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  it('prints a ticket for every new unit, on the roll of its semester', async () => {
    await open();

    expect(texts('.found h2')).toEqual(['4 new units']);
    expect(texts('h3')).toEqual([
      'Semester 1 1',
      'Semester 2 2',
      'Other times 1',
    ]);
    expect(texts('li h4')).toEqual([
      'Unit ats1000',
      'Outer space law',
      'Unit nut3009',
    ]);
    expect(texts('li .text p')).toEqual([
      'Clayton',
      'Clayton',
      'Winter semester, Prato',
    ]);
    expect(
      Array.from(page().querySelectorAll('li a'), (link) =>
        link.getAttribute('href')
      )
    ).toEqual([
      '/unit/ats1000',
      '/unit/law4575',
      '/unit/law4575',
      '/unit/law5575',
      '/unit/nut3009',
    ]);
  });

  it('moves on to the year of the next handbook by itself', async () => {
    await open([unit('sci1000', 'First semester', { newIn: YEAR + 1 })]);

    expect(texts('header')[0]).toContain(`in ${YEAR + 1}`);
    expect(texts('.found h2')).toEqual(['1 new unit']);
    expect(document.title).toBe(`New Monash Units in ${YEAR + 1} | MonSTAR`);
  });

  it('keeps the picked campus while you look at a unit', async () => {
    await open();
    pickCampus('Prato');
    expect(texts('.found h2')).toEqual(['1 new unit']);

    await harness.navigateByUrl('/about');
    await harness.navigateByUrl('/new-units');

    http.expectNone((req) => req.url.endsWith('/units/new'));
    expect(texts('.found h2')).toEqual(['1 new unit']);
    expect(texts('li h4')).toEqual(['Unit nut3009']);
  });

  it('shows one roll at a time on a phone, and never an empty one', async () => {
    viewport.set('mobile');
    await open();
    expect(texts('li h4')).toEqual(['Unit ats1000']);

    press('h3 button', 'Sem 2');
    expect(texts('li h4')).toEqual(['Outer space law']);
    expect(texts('h3 [aria-pressed="true"]')).toEqual(['Sem 2']);

    pickCampus('Prato');
    expect(texts('li h4')).toEqual(['Unit nut3009']);
    expect(texts('h3 [aria-pressed="true"]')).toEqual(['Other']);
    expect(texts('h3 :disabled')).toEqual(['Sem 1', 'Sem 2']);
  });

  it('keeps units that took over from an older one apart from the new ones', async () => {
    await open([...UNITS, TAKE_TWO]);

    expect(texts('.found h2')).toEqual(['4 new units']);
    expect(texts('.found > button')).toEqual([
      '1 more took over from an older unit',
    ]);
    expect(texts('h3').at(-1)).toBe('Take two 1');
    expect(texts('.rolls .stub')).not.toContain('FIT3234');
    expect(texts('.take-two li :is(h4, p, dt, dd)')).toEqual([
      'Data structures and algorithms 2',
      'Semester 1 and 2, Clayton, Malaysia',
      'Take 1',
      'FIT2004',
      'Take 2',
      'FIT3234',
    ]);
    expect(
      Array.from(page().querySelectorAll('.take-two a'), (link) =>
        link.getAttribute('href')
      )
    ).toEqual(['/unit/fit3234', '/unit/fit2004', '/unit/fit3234']);

    press('.found > button');
    expect(document.activeElement?.className).toBe('take-two');
  });

  it('shows them alone when they fit and no new unit does', async () => {
    await open([...UNITS, TAKE_TWO]);
    pickCampus('Prato');
    expect(texts('.take-two, .found > button')).toEqual([]);

    pickCampus('Clayton');
    press('.pills app-dropdown button');
    press('[role="option"]', 'Level 3');

    expect(texts('.found h2')).toEqual(['0 new units']);
    expect(texts('h3')).toEqual(['Take two 1']);
    expect(texts('.nothing, .found > button')).toEqual([]);
  });

  it('has a tab for them on a phone, which the link opens', async () => {
    viewport.set('mobile');
    await open([...UNITS, TAKE_TWO]);
    expect(texts('h3 button')).toEqual(['Sem 1', 'Sem 2', 'Other', 'Take two']);

    press('.found > button');

    expect(texts('h3 [aria-pressed="true"]')).toEqual(['Take two']);
    expect(texts('.take-two h4')).toEqual(['Data structures and algorithms 2']);
  });

  it('offers every unit again when nothing fits', async () => {
    await open();
    pickCampus('Prato');
    press('.pills app-dropdown button');
    press('[role="option"]', 'Level 1');
    expect(texts('.nothing')).toEqual(['Nothing fits all of that. Show all 4']);

    press('.nothing button');

    expect(texts('.found h2')).toEqual(['4 new units']);
  });

  it('links to all units when a new year has none yet', async () => {
    await open([]);

    expect(texts('.nothing p')).toEqual([
      `The new units of ${YEAR} aren't here yet.`,
    ]);
    expect(page().querySelector('.nothing a')?.getAttribute('href')).toBe(
      '/list'
    );
  });

  it('offers to try again when the new units cannot load', async () => {
    harness = await RouterTestingHarness.create('/new-units');
    http
      .expectOne((req) => req.url.endsWith('/units/new'))
      .flush(null, { status: 500, statusText: 'Server Error' });
    harness.detectChanges();
    expect(texts('[role="alert"]')).toEqual(['Could not load the new units.']);

    press('.nothing button');
    answer(UNITS);

    expect(texts('.found h2')).toEqual(['4 new units']);
  });
});
