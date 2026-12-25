import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { UserService } from './user.service';
import { inject } from '@angular/core';
import {
  catchError,
  finalize,
  Observable,
  shareReplay,
  switchMap,
  throwError,
} from 'rxjs';

// The refresh in flight, if any
let refresh$: Observable<unknown> | null = null;

/**
 * Starts a refresh, or joins the one in flight. Refresh tokens rotate, so a
 * second refresh with the same cookie would be rejected.
 *
 * The refresh runs to the end even if every caller unsubscribes: aborting it
 * could lose the new cookies after the backend has dropped the old token.
 */
function refreshOnce(userService: UserService): Observable<unknown> {
  refresh$ ??= userService.refreshToken().pipe(
    catchError((error: HttpErrorResponse) => {
      // Only a rejected token ends the session, not a network or server error
      if (error.status === 401 || error.status === 403) {
        userService.clearSession();
      }
      return throwError(() => error);
    }),
    finalize(() => (refresh$ = null)),
    shareReplay(1)
  );
  return refresh$;
}

/**
 * ! HTTP Interceptor for automatic access token refresh
 *
 * This interceptor handles token expiration transparently by:
 * 1. Detecting 401 (Unauthorized) errors from expired access tokens
 * 2. Automatically calling the /users/refresh endpoint using the long-lived refresh token
 * 3. Retrying the original failed request with the new access token
 * 4. Clearing the session if the refresh token is rejected (401 or 403 from /refresh)
 *
 * @param req - The outgoing HTTP request
 * @param next - The next handler in the interceptor chain
 * @returns Observable of the HTTP response, with automatic retry on 401 errors
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const userService = inject(UserService);

  /**
   * Skip interceptor logic for authentication endpoints to prevent infinite loops.
   * These endpoints manage tokens themselves and should not trigger refresh attempts.
   * Logout is not one of them: it needs a valid access token.
   * A refresh waits for the CSRF token, so that fetch must never wait for a refresh.
   */
  const isAuthEndpoint =
    req.url.includes('/users/google/authenticate') ||
    req.url.includes('/users/refresh') ||
    req.url.endsWith('/csrf-token');
  if (isAuthEndpoint) {
    return next(req);
  }

  const sentAs = userService.getId();

  // Process the request and handle authentication errors
  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      /**
       * Handle 401 Unauthorized - Access token expired
       * Attempt to refresh the token and retry the request once.
       */
      if (error.status === 401) {
        return refreshOnce(userService).pipe(
          switchMap(() => {
            // Another tab signed in meanwhile: don't post, delete or log out as
            // that account
            const accountChanged =
              !!sentAs && sentAs !== userService.latestAccount();
            return accountChanged && req.method !== 'GET'
              ? throwError(() => error)
              : next(req);
          })
        );
      }

      /**
       * Handle 403 Forbidden from /users/refresh - Refresh token expired
       * Clear the session immediately as the user needs to re-authenticate.
       */
      if (error.status === 403 && req.url.includes('/users/refresh')) {
        userService.clearSession();
      }

      // Re-throw all other errors for normal error handling
      return throwError(() => error);
    })
  );
};
