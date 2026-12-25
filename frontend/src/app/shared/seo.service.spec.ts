import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Routes } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AboutComponent } from '@features/info/about/about.component';
import { ChangelogComponent } from '@features/info/changelog/changelog.component';
import { PrivacyComponent } from '@features/info/privacy/privacy.component';
import { TermsAndCondsComponent } from '@features/info/terms-and-conds/terms-and-conds.component';
import { JobsBoardComponent } from '@features/jobs/jobs-board.component';
import { UnitMapComponent } from '@features/units/unit-map/unit-map.component';
import { BASE_URL } from './constants';
import { SeoService } from './seo.service';

describe('SeoService', () => {
  const originalTitle = document.title;
  let link: HTMLLinkElement;

  const canonicals = () =>
    Array.from(document.querySelectorAll('link[rel="canonical"]'), (l) =>
      l.getAttribute('href')
    );

  const removeCanonicals = () =>
    document
      .querySelectorAll('link[rel="canonical"]')
      .forEach((l) => l.remove());

  beforeEach(() => {
    // Specs of other pages can leave theirs behind
    removeCanonicals();
    // What index.html ships with
    document.title = 'Default title';
    link = document.createElement('link');
    link.rel = 'canonical';
    link.setAttribute('href', 'https://site/');
    document.head.appendChild(link);
  });

  afterEach(() => {
    removeCanonicals();
    document.title = originalTitle;
  });

  it('puts the default title and canonical link back on leaving a page', () => {
    const seo = TestBed.inject(SeoService);

    seo.set('FIT1045 reviews', {}, 'https://site/unit/fit1045');
    expect(document.title).toBe('FIT1045 reviews');
    expect(canonicals()).toEqual(['https://site/unit/fit1045']);

    seo.clear();
    expect(document.title).toBe('Default title');
    expect(canonicals()).toEqual(['https://site/']);
  });

  it('reads the defaults of a page that arrives with its own tags', () => {
    document.title = 'FIT1045 reviews';
    document.querySelector('title')!.dataset['default'] = 'Default title';
    link.setAttribute('href', 'https://site/unit/fit1045');
    link.dataset['default'] = 'https://site/';
    const seo = TestBed.inject(SeoService);
    delete document.querySelector('title')!.dataset['default'];

    seo.clear();
    expect(document.title).toBe('Default title');
    expect(canonicals()).toEqual(['https://site/']);
  });

  it('gives each page its own canonical link, and only while it is open', async () => {
    const routes: Routes = [
      { path: 'about', component: AboutComponent },
      { path: 'changelog', component: ChangelogComponent },
      { path: 'privacy', component: PrivacyComponent },
      { path: 'terms-and-conditions', component: TermsAndCondsComponent },
      { path: 'jobs', component: JobsBoardComponent },
      { path: 'map/:unitcode', component: UnitMapComponent },
      { path: '**', children: [] },
    ];
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
      ],
    });
    const harness = await RouterTestingHarness.create();

    for (const [url, path] of [
      ['/about', '/about'],
      ['/changelog', '/changelog'],
      ['/privacy', '/privacy'],
      ['/terms-and-conditions', '/terms-and-conditions'],
      ['/jobs', '/jobs'],
      ['/map/FIT1045', '/map/fit1045'],
    ]) {
      await harness.navigateByUrl(url);
      expect(canonicals()).toEqual([BASE_URL + path]);
    }

    await harness.navigateByUrl('/elsewhere');
    expect(canonicals()).toEqual(['https://site/']);
  });
});
