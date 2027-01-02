import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../../app.routes';
import { IElective } from '../unit.schema';

describe('ElectivesComponent', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;

  const unit = (
    unitCode: string,
    more: Partial<IElective> = {}
  ): IElective => ({
    unitCode,
    name: `Unit ${unitCode}`,
    level: 1,
    creditPoints: 6,
    school: 'Faculty of Arts',
    academicOrg: 'School of Music',
    elective: 'open',
    conditions: [],
    assessments: [
      { name: 'Essay', type: 'written', weight: 100, hurdle: null },
    ],
    offerings: [{ location: 'Clayton', period: 'First semester' }],
    reviewCount: 0,
    ratingCount: 0,
    overallRating: 0,
    score: 0,
    ...more,
  });
  const UNITS = [
    unit('ats1000', {
      reviewCount: 3,
      ratingCount: 5,
      overallRating: 4.25,
      score: 4,
      assessments: [
        { name: 'Essay', type: 'written', weight: 60, hurdle: 'Pass it' },
        { name: 'Talk', type: 'presentation', weight: 40, hurdle: null },
      ],
    }),
    unit('sci1000', {
      school: 'Faculty of Science',
      assessments: [
        { name: 'Exam', type: 'examination', weight: 100, hurdle: null },
      ],
    }),
  ];
  const CLAYTON = '/electives?campus=Clayton&when=semester-1';

  const page = () => harness.routeNativeElement as HTMLElement;
  const text = (selector: string) =>
    page().querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();
  const names = () =>
    Array.from(page().querySelectorAll('h3'), (name) =>
      name.textContent?.trim()
    );
  const press = (selector: string) => {
    page().querySelector<HTMLElement>(selector)?.click();
    harness.detectChanges();
  };
  const request = () =>
    http.expectOne((req) => req.url.endsWith('/units/electives'));
  const open = async (url: string) => {
    harness = await RouterTestingHarness.create(url);
    request().flush(UNITS);
    harness.detectChanges();
  };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  it('leaves out what you switch off, and keeps it in the link', async () => {
    await open(CLAYTON);
    expect(text('.found h2')).toBe('2 electives');
    expect(names()).toEqual(['Unit ats1000', 'Unit sci1000']);

    press('.without .exams');

    expect(text('.found h2')).toBe('1 elective');
    expect(names()).toEqual(['Unit ats1000']);
    expect(page().querySelector('.exams')?.ariaPressed).toBe('true');
    expect(TestBed.inject(Location).path()).toBe(
      `${CLAYTON}&without=exams&sort=rating`
    );

    press('.without .exams');
    expect(text('.found h2')).toBe('2 electives');
  });

  it('opens a shared link, whatever the unit list was set to', async () => {
    localStorage.setItem('selectedCampuses', '["Caulfield"]');
    await open(`${CLAYTON}&faculty=Science`);

    expect(names()).toEqual(['Unit sci1000']);
    expect(text('app-dropdown')).toBe('Clayton');
  });

  it('says what each task counts for, and which one is a hurdle', async () => {
    await open(`${CLAYTON}&without=exams`);

    expect(page().querySelector('h3 a')?.getAttribute('href')).toBe(
      '/unit/ats1000'
    );
    expect(text('.rating')).toBe('Rated 4.3 out of 5, 5 ratings, 3 reviews');
    expect(text('.wall li')).toBe('Essay 60% , hurdle');
  });

  it('offers a way back when nothing fits', async () => {
    await open(`${CLAYTON}&without=exams&faculty=Science`);
    expect(text('.found h2')).toBe('0 electives');
    expect(text('.nothing')).toBe(
      'Nothing fits all of that. Allow exams: 1 Any faculty: 1'
    );

    press('.nothing button');

    expect(names()).toEqual(['Unit sci1000']);
    expect(page().querySelector('.exams')?.ariaPressed).toBe('false');
  });

  it('offers to try again when the electives cannot load', async () => {
    harness = await RouterTestingHarness.create(CLAYTON);
    request().flush(null, { status: 500, statusText: 'Server Error' });
    harness.detectChanges();
    expect(text('[role="alert"]')).toBe('Could not load the electives.');

    press('.nothing button');
    request().flush(UNITS);
    harness.detectChanges();

    expect(text('.found h2')).toBe('2 electives');
    expect(page().querySelector('[role="alert"]')).toBeNull();
  });
});
