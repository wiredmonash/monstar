import { inject } from '@angular/core';
import { CanActivateFn, RedirectCommand, Router } from '@angular/router';
import { first, map } from 'rxjs';
import { UserService } from './user.service';

/** Sends visitors who are signed out to the sign-in page, and back after it. */
export const authGuard: CanActivateFn = (_route, { url }) => {
  const users = inject(UserService);
  const signIn = new RedirectCommand(inject(Router).createUrlTree(['/auth']), {
    state: { returnTo: url },
  });
  return users.sessionAnswered$.pipe(
    first(Boolean),
    map(() => users.currentUserValue !== null || signIn)
  );
};
