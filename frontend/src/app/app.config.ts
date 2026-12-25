import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  APP_INITIALIZER,
  ApplicationConfig,
  provideZoneChangeDetection,
} from '@angular/core';
import { provideAnimations } from '@angular/platform-browser/animations';
import {
  PreloadAllModules,
  provideRouter,
  withEnabledBlockingInitialNavigation,
  withInMemoryScrolling,
  withNavigationErrorHandler,
  withPreloading,
} from '@angular/router';
import { routes } from './app.routes';
import { authInterceptor } from '@features/users/auth.interceptor';
import { sessionLockInterceptor } from '@features/users/session-lock.interceptor';
import { csrfInterceptor } from '@shared/csrf.interceptor';
import { navigationErrorHandler } from '@shared/navigation-error.handler';
import { UserService } from '@features/users/user.service';

function initializeAuth(userService: UserService) {
  // Returns nothing to wait for, so the page shows while the check runs
  return () => userService.checkSession();
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(
      routes,
      withInMemoryScrolling({
        scrollPositionRestoration: 'top',
        anchorScrolling: 'enabled',
      }),
      withNavigationErrorHandler(navigationErrorHandler),
      // Downloads the page alongside the sign-in check, not after it
      withEnabledBlockingInitialNavigation(),
      // Then downloads the other pages, so the next click doesn't wait
      withPreloading(PreloadAllModules)
    ),
    provideHttpClient(
      withInterceptors([
        csrfInterceptor,
        authInterceptor,
        sessionLockInterceptor,
      ])
    ),
    provideAnimations(),
    {
      provide: APP_INITIALIZER,
      useFactory: initializeAuth,
      deps: [UserService],
      multi: true,
    },
  ],
};
