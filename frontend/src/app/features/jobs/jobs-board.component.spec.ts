import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { NotFoundComponent } from '@features/info/not-found/not-found.component';
import { BASE_URL } from '@shared/constants';
import { routes } from '../../app.routes';
import { PLACES } from './places';

describe('JobsBoardComponent', () => {
  let harness: RouterTestingHarness;

  const page = () => harness.routeNativeElement as HTMLElement;
  const texts = (selector: string) =>
    Array.from(page().querySelectorAll(selector), (element) =>
      (element.textContent ?? '').trim()
    );
  const press = async (selector: string, text: string) => {
    Array.from(page().querySelectorAll<HTMLElement>(selector))
      .find((element) => element.textContent?.includes(text))
      ?.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
  };
  const namesOf = (...kinds: string[]) =>
    PLACES.filter((place) => kinds.includes(place.kind))
      .map((place) => place.name)
      .sort();
  const canonical = () =>
    document.querySelector('link[rel="canonical"]')?.getAttribute('href');

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    harness = await RouterTestingHarness.create('/jobs');
  });

  it('gives each kind its own address, title and flyers', async () => {
    const everything = namesOf('paid', 'volunteering', 'student-teams');
    const title = document.title;
    expect(texts('h3').sort()).toEqual(everything);
    expect(canonical()).toBe(BASE_URL + '/jobs');

    await press('h1 a', 'volunteer');
    expect(TestBed.inject(Router).url).toBe('/jobs/volunteering');
    expect(texts('h3').sort()).toEqual(namesOf('volunteering'));
    expect(document.title).toContain('Monash Volunteering');
    expect(canonical()).toBe(BASE_URL + '/jobs/volunteering');

    await press('h1 a', 'volunteer');
    expect(TestBed.inject(Router).url).toBe('/jobs');
    expect(texts('h3').sort()).toEqual(everything);
    expect(document.title).toBe(title);
  });

  it('keeps the picked skill when the kind changes', async () => {
    await press('.skills button', 'Coding');
    const flyers = Array.from(page().querySelectorAll('.flyer'));
    expect(flyers.length).toBeGreaterThan(0);
    expect(flyers.every((flyer) => flyer.querySelector('.wanted'))).toBeTrue();
    expect(texts('h1 a')[1]).toContain('0 places');

    await press('h1 a', 'volunteer');
    expect(texts('.nothing')[0]).toContain('No flyers for Coding here yet.');

    await press('.nothing button', 'Show any skill');
    expect(texts('h3').sort()).toEqual(namesOf('volunteering'));
  });

  it('has no page for a kind it does not know', async () => {
    expect(await harness.navigateByUrl('/jobs/gardening')).toBeInstanceOf(
      NotFoundComponent
    );
  });
});
