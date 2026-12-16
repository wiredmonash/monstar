import { Routes } from '@angular/router';

// Home and the 404 page load with the app. Every other page is its own download.
import { HomeComponent } from './routes/home/home.component';
import { NotFoundComponent } from './routes/not-found/not-found.component';

export const routes: Routes = [
  { path: '', component: HomeComponent },
  {
    path: 'auth',
    loadComponent: () =>
      import('@routes/auth/auth.component').then((m) => m.AuthComponent),
  },
  {
    path: 'list',
    loadComponent: () =>
      import('@routes/unit-list/unit-list.component').then(
        (m) => m.UnitListComponent
      ),
  },
  {
    path: 'user/:username',
    loadComponent: () =>
      import('@routes/user-profile/user-profile.component').then(
        (m) => m.UserProfileComponent
      ),
  },
  {
    path: 'unit/:unitcode',
    loadComponent: () =>
      import('@routes/unit-overview/unit-overview.component').then(
        (m) => m.UnitOverviewComponent
      ),
    data: { hideFooter: true },
  },
  {
    path: 'map/:unitcode',
    loadComponent: () =>
      import('@routes/unit-map/unit-map.component').then(
        (m) => m.UnitMapComponent
      ),
  },
  {
    path: 'terms-and-conditions',
    loadComponent: () =>
      import('@routes/terms-and-conds/terms-and-conds.component').then(
        (m) => m.TermsAndCondsComponent
      ),
  },
  {
    path: 'privacy',
    loadComponent: () =>
      import('@routes/privacy/privacy.component').then(
        (m) => m.PrivacyComponent
      ),
  },
  {
    path: 'jobs',
    loadComponent: () =>
      import('@routes/jobs-board/jobs-board.component').then(
        (m) => m.JobsBoardComponent
      ),
    data: { hideFooter: true },
  },
  {
    path: 'about',
    loadComponent: () =>
      import('@routes/about/about.component').then((m) => m.AboutComponent),
  },
  {
    path: 'changelog',
    loadComponent: () =>
      import('@routes/changelog/changelog.component').then(
        (m) => m.ChangelogComponent
      ),
  },

  // 404 Not Found for all other routes
  { path: '**', component: NotFoundComponent },
];
