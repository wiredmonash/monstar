import { Location } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { authGuard } from './auth.guard';
import { UserService } from './user.service';

@Component({ standalone: true, template: '' })
class PageComponent {}

describe('authGuard', () => {
  let users: {
    sessionAnswered$: BehaviorSubject<boolean>;
    currentUserValue: object | null;
  };
  let router: Router;

  beforeEach(() => {
    users = {
      sessionAnswered$: new BehaviorSubject(false),
      currentUserValue: null,
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'grades',
            component: PageComponent,
            canActivate: [authGuard],
          },
          { path: 'auth', component: PageComponent },
        ]),
        { provide: UserService, useValue: users },
      ],
    });
    router = TestBed.inject(Router);
  });

  it('sends a visitor to sign in, with the page to come back to', async () => {
    users.sessionAnswered$.next(true);
    // A shared plan is all in the part after the #
    const page = '/grades?unit=fit2004#v=1&c=City%20(Melbourne)&w=FIT1045';
    await router.navigateByUrl(page);
    expect(router.url).toBe('/auth');
    expect(TestBed.inject(Location).getState()).toEqual(
      jasmine.objectContaining({ returnTo: page })
    );
  });

  it('lets a student in, once the session check has found them', async () => {
    const arrived = router.navigateByUrl('/grades');
    await new Promise((done) => setTimeout(done));
    expect(router.url).toBe('/');
    users.currentUserValue = { _id: 'a' };
    users.sessionAnswered$.next(true);
    await arrived;
    expect(router.url).toBe('/grades');
  });
});
