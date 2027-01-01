import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AboutComponent } from './about.component';
import { CONTRIBUTORS } from './contributors';

describe('AboutComponent contributors', () => {
  let fixture: ComponentFixture<AboutComponent>;
  let page: HTMLElement;
  let http: HttpTestingController;
  let pictures: jasmine.Spy;

  const request = (page = 1) =>
    http.expectOne(
      ({ url, params }) =>
        url.endsWith('/monstar/contributors') &&
        params.get('page') === String(page)
    );
  const people = () =>
    Array.from(page.querySelectorAll('b + span'), (stars) => [
      stars.previousElementSibling?.textContent,
      stars.textContent?.trim(),
    ]);

  beforeEach(() => {
    pictures = spyOnProperty(HTMLImageElement.prototype, 'src', 'set');
    TestBed.configureTestingModule({
      imports: [AboutComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(AboutComponent);
    page = fixture.nativeElement;
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('shows what GitHub sends, with new people and without bots', () => {
    request().flush([
      { login: 'jenul-ferdinand', type: 'User', contributions: 1900 },
      { login: 'dependabot[bot]', type: 'Bot', contributions: 63 },
      { login: 'wired-monash', type: 'User', contributions: 6 },
      { login: 'newcomer', type: 'User', contributions: 1 },
    ]);
    fixture.detectChanges();

    expect(people()).toEqual([
      ['Jenul Ferdinand', '1,900 stars for starting it and keeping it going'],
      ['WIRED', '6 stars for the club behind it'],
      ['newcomer', '1 star'],
    ]);
    expect(page.querySelector('header p')?.textContent).toContain(
      '1,907 of them so far, by 2 people and the club'
    );
  });

  it('shows the GitHub picture of each person, and only the star when it does not load', () => {
    request().flush([]);
    const [first, second] = Array.from(page.querySelectorAll('img'));
    first.dispatchEvent(new Event('error'));

    expect(pictures.calls.allArgs().flat()).toEqual(
      CONTRIBUTORS.map(
        ({ login }) => `https://avatars.githubusercontent.com/${login}?s=128`
      )
    );
    expect(getComputedStyle(first).visibility).toBe('hidden');
    expect(getComputedStyle(second).visibility).toBe('visible');
  });

  it('asks for more until it has everybody', () => {
    const accounts = Array.from({ length: 130 }, (_, i) => ({
      login: `person-${i}`,
      type: 'User',
      contributions: 130 - i,
    }));

    request().flush(accounts.slice(0, 100));
    request(2).flush(accounts.slice(100));
    fixture.detectChanges();

    expect(people().length).toBe(130);
  });

  [
    { body: null, status: 403, statusText: 'rate limit exceeded' },
    { body: { message: 'Moved' }, status: 200, statusText: 'OK' },
    { body: [], status: 200, statusText: 'OK' },
  ].forEach(({ body, ...answer }) =>
    it(`keeps everyone it knows when GitHub answers ${answer.status} with ${JSON.stringify(body)}`, () => {
      const beforeTheAnswer = people();
      expect(beforeTheAnswer.length).toBe(CONTRIBUTORS.length);

      request().flush(body, answer);
      fixture.detectChanges();
      expect(people()).toEqual(beforeTheAnswer);
    })
  );
});
