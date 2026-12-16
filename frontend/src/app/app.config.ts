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
import { catchError, of } from 'rxjs';
import { routes } from './app.routes';
import { reloadOnMissingScript } from './reload-on-missing-script';
import { authInterceptor } from './shared/interceptors/auth.interceptor';
import { csrfInterceptor } from './shared/interceptors/csrf.interceptor';
import { UserService } from './shared/services/api/user.service';

function initializeAuth(userService: UserService) {
  return () =>
    userService.validateSession().pipe(
      catchError(() => of(null)) // Silently fail if not logged in
    );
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
      withNavigationErrorHandler(reloadOnMissingScript),
      // Downloads the page alongside the sign-in check, not after it
      withEnabledBlockingInitialNavigation(),
      // Then downloads the other pages, so the next click doesn't wait
      withPreloading(PreloadAllModules)
    ),
    provideHttpClient(withInterceptors([csrfInterceptor, authInterceptor])),
    provideAnimations(),
    {
      provide: APP_INITIALIZER,
      useFactory: initializeAuth,
      deps: [UserService],
      multi: true,
    },
  ],
};
