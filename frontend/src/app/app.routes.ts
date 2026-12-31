import { Routes, UrlMatcher } from '@angular/router';

// Home and the 404 page load with the app. Every other page is its own download.
import { HomeComponent } from '@features/home/home.component';
import { NotFoundComponent } from '@features/info/not-found/not-found.component';
import { KIND_PAGES } from '@features/jobs/jobs-board.seo';
import { authGuard } from '@features/users/auth.guard';

const jobsPages: UrlMatcher = (segments) => {
  const [page, kind] = segments;
  if (page?.path !== 'jobs' || segments.length > 2) return null;
  if (!kind) return { consumed: segments };
  return KIND_PAGES.some((option) => option.kind === kind.path)
    ? { consumed: segments, posParams: { kind } }
    : null;
};

export const routes: Routes = [
  { path: '', component: HomeComponent },
  {
    path: 'auth',
    loadComponent: () =>
      import('@features/users/auth/auth.component').then(
        (m) => m.AuthComponent
      ),
  },
  {
    path: 'list',
    loadComponent: () =>
      import('@features/units/unit-list/unit-list.component').then(
        (m) => m.UnitListComponent
      ),
  },
  {
    path: 'user/:username',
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
    path: 'map/:unitcode',
    loadComponent: () =>
      import('@features/units/unit-map/unit-map.component').then(
        (m) => m.UnitMapComponent
      ),
  },
  {
    path: 'terms-and-conditions',
    loadComponent: () =>
      import('@features/info/terms-and-conds/terms-and-conds.component').then(
        (m) => m.TermsAndCondsComponent
      ),
  },
  {
    path: 'privacy',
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
    path: 'about',
    loadComponent: () =>
      import('@features/info/about/about.component').then(
        (m) => m.AboutComponent
      ),
  },
  {
    path: 'changelog',
    loadComponent: () =>
      import('@features/info/changelog/changelog.component').then(
        (m) => m.ChangelogComponent
      ),
  },

  { path: 'unit/:unitcode/review', redirectTo: 'unit/:unitcode' },

  // 404 Not Found for all other routes
  { path: '**', component: NotFoundComponent },
];
