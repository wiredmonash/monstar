import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NewUnitPostersComponent } from './new-unit-posters.component';

describe('NewUnitPostersComponent', () => {
  const YEAR = new Date().getFullYear();
  let fixture: ComponentFixture<NewUnitPostersComponent>;

  const request = () =>
    TestBed.inject(HttpTestingController).expectOne((req) =>
      req.url.endsWith('/units/new')
    );
  const page = () => {
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    fixture = TestBed.createComponent(NewUnitPostersComponent);
  });

  it('shows a poster for a new unit, and links to all of them', () => {
    expect(page().querySelector('h2')?.textContent).toBe(
      `Premiering in ${YEAR}`
    );

    request().flush([
      {
        unitCode: 'law4575',
        name: 'Outer space law',
        level: 4,
        school: 'Faculty of Law',
        newIn: YEAR,
        offerings: [{ location: 'Clayton', period: 'Second semester' }],
      },
      {
        unitCode: 'fit3234',
        name: 'Data structures and algorithms 2',
        level: 3,
        school: 'Faculty of Information Technology',
        newIn: null,
        tookOver: { year: YEAR, from: ['fit2004'] },
        offerings: [{ location: 'Clayton', period: 'First semester' }],
      },
    ]);

    expect(page().querySelectorAll('.poster').length).toBe(1);
    const poster = page().querySelector('.poster');
    expect(poster?.getAttribute('href')).toBe('/unit/law4575');
    expect(poster?.querySelector('h3')?.textContent).toBe('Outer space law');
    expect(
      poster?.querySelector('.credits')?.textContent?.replace(/\s+/g, ' ')
    ).toBe('Semester 2 Clayton LAW4575');
    expect(page().querySelector('header a')?.getAttribute('href')).toBe(
      '/new-units'
    );
  });

  it('leaves the home page when there are none', () => {
    request().flush([]);

    expect(page().querySelector('section, p-divider')).toBeNull();
  });

  it('leaves the home page when they cannot load', () => {
    request().flush(null, { status: 500, statusText: 'Server Error' });

    expect(page().querySelector('section, p-divider')).toBeNull();
  });
});
