import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  PreloadAllModules,
  provideRouter,
  RouterPreloader,
  Routes,
  withPreloading,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AboutComponent } from '@features/info/about/about.component';
import { ChangelogComponent } from '@features/info/changelog/changelog.component';
import { PrivacyComponent } from '@features/info/privacy/privacy.component';
import { TermsAndCondsComponent } from '@features/info/terms-and-conds/terms-and-conds.component';
import { JobsBoardComponent } from '@features/jobs/jobs-board.component';
import { PerksComponent } from '@features/perks/perks.component';
import { ElectivesComponent } from '@features/units/electives/electives.component';
import { NewUnitsComponent } from '@features/units/new-units/new-units.component';
import { UnitListComponent } from '@features/units/unit-list/unit-list.component';
import { UnitMapComponent } from '@features/units/unit-map/unit-map.component';
import { BASE_URL } from '@shared/constants';
import { MessageService } from 'primeng/api';
import { concat, ignoreElements, of } from 'rxjs';
import { routes } from './app.routes';

describe('Canonical links of the pages', () => {
  const canonicals = () =>
    Array.from(document.querySelectorAll('link[rel="canonical"]'), (l) =>
      l.getAttribute('href')
    );

  const removeCanonicals = () =>
    document
      .querySelectorAll('link[rel="canonical"]')
      .forEach((l) => l.remove());

  // Specs of other pages can leave theirs behind
  beforeEach(removeCanonicals);

  afterEach(removeCanonicals);

  it('gives each page its own canonical link, and only while it is open', async () => {
    const routes: Routes = [
      { path: 'about', component: AboutComponent },
      { path: 'changelog', component: ChangelogComponent },
      { path: 'privacy', component: PrivacyComponent },
      { path: 'terms-and-conditions', component: TermsAndCondsComponent },
      { path: 'jobs', component: JobsBoardComponent },
      { path: 'perks', component: PerksComponent },
      { path: 'electives', component: ElectivesComponent },
      { path: 'new-units', component: NewUnitsComponent },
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
      ['/perks', '/perks'],
      ['/electives?campus=Malaysia', '/electives'],
      ['/new-units', '/new-units'],
      ['/map/FIT1045', '/map/fit1045'],
    ]) {
      await harness.navigateByUrl(url);
      expect(canonicals()).toEqual([BASE_URL + path]);
    }

    await harness.navigateByUrl('/elsewhere');
    expect(canonicals()).toEqual([BASE_URL + '/']);
  });
});

describe('The unit list and its fonts', () => {
  const list = routes.find((route) => route.path === 'list')!;

  beforeEach(() => jasmine.clock().install());

  afterEach(() => jasmine.clock().uninstall());

  it('opens once they are there', async () => {
    spyOn(document.fonts, 'load').and.resolveTo([]);

    expect(await list.loadComponent!()).toBe(UnitListComponent);
  });

  it('waits three seconds for them at most', async () => {
    spyOn(document.fonts, 'load').and.returnValue(new Promise(() => {}));
    const opened = jasmine.createSpy();
    const opening = Promise.resolve(list.loadComponent!()).then(opened);

    jasmine.clock().tick(2999);
    await new Promise((done) => requestAnimationFrame(done));
    expect(opened).not.toHaveBeenCalled();

    jasmine.clock().tick(1);
    await opening;
    expect(opened).toHaveBeenCalledWith(UnitListComponent);
  });
});

describe('Pages that wait before they open', () => {
  const wait = () =>
    concat(inject(RouterPreloader).preload().pipe(ignoreElements()), of(true));

  routes
    .filter(
      ({ canActivate, resolve, component }) =>
        canActivate || (resolve && !component)
    )
    .forEach((route) =>
      it(`shows /${route.path} when its download ends during the wait`, async () => {
        TestBed.configureTestingModule({
          providers: [
            provideRouter(
              [{ ...route, canActivate: [wait] }],
              withPreloading(PreloadAllModules)
            ),
            provideHttpClient(),
            provideHttpClientTesting(),
            provideNoopAnimations(),
            MessageService,
          ],
        });
        const harness = await RouterTestingHarness.create();
        expect(await harness.navigateByUrl(`/${route.path}`)).not.toBeNull();
      })
    );
});

describe('The changelog', () => {
  it('opens with its title font there', async () => {
    const style = document.createElement('style');
    style.textContent =
      '@font-face { font-family: Ryzes; src: url(/fonts/Ryzes.ttf) }';
    document.head.append(style);
    TestBed.configureTestingModule({ providers: [provideRouter(routes)] });

    await RouterTestingHarness.create('/changelog');

    expect(document.fonts.check('1em Ryzes')).toBeTrue();
    style.remove();
  });
});
