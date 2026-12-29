import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AboutComponent } from './about.component';

describe('AboutComponent contributors', () => {
  let fixture: ComponentFixture<AboutComponent>;
  let page: HTMLElement;
  let http: HttpTestingController;

  const request = () =>
    http.expectOne(({ url }) => url.endsWith('/monstar/contributors'));
  const numbers = () =>
    page.querySelectorAll(
      '.contributors-summary, .contributor-stats, .contribution-progress'
    );

  beforeEach(() => {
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

  it('shows the counts that GitHub sends', () => {
    request().flush([
      {
        login: 'first',
        type: 'User',
        avatar_url: 'data:,',
        contributions: 30,
        html_url: 'https://github.com/first',
      },
    ]);
    fixture.detectChanges();
    expect(numbers().length).toBe(3);
    expect(page.querySelector('.stat-value')?.textContent).toContain('30');
  });

  it('shows people without counts when GitHub refuses', () => {
    spyOn(console, 'error');
    request().flush(null, { status: 403, statusText: 'rate limit exceeded' });
    fixture.detectChanges();
    expect(page.querySelectorAll('.contributor-card').length).toBe(4);
    expect(numbers().length).toBe(0);
  });
});
