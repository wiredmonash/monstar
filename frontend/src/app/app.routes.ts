import { Routes, UrlMatcher } from '@angular/router';

// Home and the 404 page load with the app. Every other page is its own download.
import { heroResolver } from '@features/home/hero/hero.resolver';
import { HomeComponent } from '@features/home/home.component';
import { NotFoundComponent } from '@features/info/not-found/not-found.component';
import { KIND_PAGES } from '@features/jobs/jobs-board.seo';
import { authGuard } from '@features/users/auth.guard';
import { loadPageAssets } from '@shared/page-assets.helper';

const jobsPages: UrlMatcher = (segments) => {
  const [page, kind] = segments;
  if (page?.path !== 'jobs' || segments.length > 2) return null;
  if (!kind) return { consumed: segments };
  return KIND_PAGES.some((option) => option.kind === kind.path)
    ? { consumed: segments, posParams: { kind } }
    : null;
};

const UNIT_LIST_FONTS = [
  ...[400, 500, 600, 700, 800].map((weight) => `${weight} 1em Poppins`),
  '1em "Inter Latin"',
  '1em Ryzes',
  '1em primeicons',
  '1em bootstrap-icons-used',
];
const LONGEST_FONT_WAIT = 3000;

const unitListFonts = () =>
  Promise.race([
    Promise.allSettled(
      UNIT_LIST_FONTS.map((font) => document.fonts.load(font))
    ),
    new Promise((done) => setTimeout(done, LONGEST_FONT_WAIT)),
  ]);

export const routes: Routes = [
  { path: '', component: HomeComponent, resolve: { hero: heroResolver } },
  {
    path: 'auth',
    title: 'Sign in | MonSTAR',
    loadComponent: () =>
      import('@features/users/auth/auth.component').then(
        (m) => m.AuthComponent
      ),
  },
  {
    path: 'list',
    loadComponent: () =>
      Promise.all([
        import('@features/units/unit-list/unit-list.component'),
        unitListFonts(),
      ]).then(([m]) => m.UnitListComponent),
  },
  {
    path: 'electives',
    loadComponent: () =>
      Promise.all([
        import('@features/units/electives/electives.component'),
        loadPageAssets([]),
      ]).then(([m]) => m.ElectivesComponent),
  },
  {
    path: 'new-units',
    loadComponent: () =>
      Promise.all([
        import('@features/units/new-units/new-units.component'),
        loadPageAssets([]),
      ]).then(([m]) => m.NewUnitsComponent),
  },
  {
    path: 'user/:username',
    title: 'Profile | MonSTAR',
    loadComponent: () =>
      import('@features/users/user-profile/user-profile.component').then(
        (m) => m.UserProfileComponent
      ),
  },
  {
    path: 'unit/:unitcode',
    loadComponent: () =>
      import('@features/units/unit-overview/unit-overview.component').then(
        (m) => m.UnitOverviewComponent
      ),
    data: { hideFooter: true },
  },
  {
    path: 'unit/:unitcode/review',
    loadChildren: () =>
      import('@features/reviews/review-form/review-form.component').then(
        ({ ReviewFormComponent: component }) => [
          { path: '', component },
          { path: ':reviewId', component },
        ]
      ),
    resolve: {
      pictures: () =>
        loadPageAssets([
          'emotes/emote-default-640.webp',
          'emotes/emote-cool-448.webp',
          'art/ice-cream.svg',
          'art/kettlebell.svg',
          'art/pocket-tool.svg',
        ]),
    },
    data: { hideFooter: true },
  },
  {
    path: 'map/:unitcode',
    title: 'Unit map | MonSTAR',
    loadComponent: () =>
      import('@features/units/unit-map/unit-map.component').then(
        (m) => m.UnitMapComponent
      ),
  },
  {
    path: 'terms-and-conditions',
    title: 'Terms and Conditions | MonSTAR',
    loadComponent: () =>
      import('@features/info/terms-and-conds/terms-and-conds.component').then(
        (m) => m.TermsAndCondsComponent
      ),
  },
  {
    path: 'privacy',
    title: 'Privacy | MonSTAR',
    loadComponent: () =>
      import('@features/info/privacy/privacy.component').then(
        (m) => m.PrivacyComponent
      ),
  },
  {
    matcher: jobsPages,
    loadComponent: () =>
      import('@features/jobs/jobs-board.component').then(
        (m) => m.JobsBoardComponent
      ),
  },
  {
    path: 'grades',
    loadChildren: () =>
      import('@features/grades/grades.component').then((m) => [
        { path: '', component: m.GradesComponent },
      ]),
    canActivate: [authGuard],
  },
  {
    path: 'free-time',
    title: 'Free time | MonSTAR',
    loadChildren: () =>
      Promise.all([
        import('@features/free-time/free-time.component'),
        import('@features/free-time/my-groups/my-groups.component'),
        import('@features/free-time/change-timetable/change-timetable.component'),
        import('@features/free-time/group/group.component'),
      ]).then(([page, groups, timetable, group]) => [
        {
          path: '',
          component: page.FreeTimeComponent,
          children: [
            {
              path: '',
              component: groups.MyGroupsComponent,
              canActivate: [authGuard],
            },
            {
              path: 'timetable',
              component: timetable.ChangeTimetableComponent,
              canActivate: [authGuard],
            },
            {
              path: ':groupId',
              component: group.GroupComponent,
              canActivate: [authGuard],
              data: { openToVisitors: true },
            },
          ],
        },
      ]),
  },
  {
    path: 'perks',
    loadChildren: () =>
      Promise.all([
        import('@features/perks/perks.component'),
        import('@features/perks/perks.resolver'),
      ]).then(([page, { perksResolver }]) => [
        {
          path: '',
          component: page.PerksComponent,
          resolve: { pictures: perksResolver },
        },
      ]),
  },
  {
    path: 'about',
    title: 'Contributions | MonSTAR',
    loadComponent: () =>
      import('@features/info/about/about.component').then(
        (m) => m.AboutComponent
      ),
  },
  {
    path: 'changelog',
    title: 'Changelog | MonSTAR',
    loadChildren: () =>
      import('@features/info/changelog/changelog.component').then((m) => [
        { path: '', component: m.ChangelogComponent },
      ]),
    resolve: { fonts: () => loadPageAssets([]) },
  },

  // 404 Not Found for all other routes
  {
    path: '**',
    title: 'Page not found | MonSTAR',
    component: NotFoundComponent,
  },
];
