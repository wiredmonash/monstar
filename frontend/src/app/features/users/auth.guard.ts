import { inject } from '@angular/core';
import { CanActivateFn, RedirectCommand, Router } from '@angular/router';
import { first, switchMap } from 'rxjs';
import { StudentKeyService } from './student-key.service';
import { UserService } from './user.service';

export const authGuard: CanActivateFn = (_route, { url }) => {
  const users = inject(UserService);
  const studentKey = inject(StudentKeyService);
  const signIn = new RedirectCommand(inject(Router).createUrlTree(['/auth']), {
    state: { returnTo: url },
    onSameUrlNavigation: 'reload',
  });
  return users.sessionAnswered$.pipe(
    first((answered) => answered !== undefined),
    switchMap(async (answered) => {
      const userId = answered ? users.getId() : users.lastAccount;
      return (!!userId && (await studentKey.has(userId))) || signIn;
    })
  );
};
