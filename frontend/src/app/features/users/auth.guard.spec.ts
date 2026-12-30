import { Location } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { authGuard } from './auth.guard';
import { StudentKeyService } from './student-key.service';
import { UserService } from './user.service';

@Component({ standalone: true, template: '' })
class PageComponent {}

describe('authGuard', () => {
  let users: {
    sessionAnswered$: BehaviorSubject<boolean>;
    getId: () => string | undefined;
  };
  let studentKey: { has: jasmine.Spy };
  let router: Router;

  beforeEach(() => {
    users = {
      sessionAnswered$: new BehaviorSubject(false),
      getId: () => undefined,
    };
    studentKey = { has: jasmine.createSpy().and.resolveTo(true) };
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
        { provide: StudentKeyService, useValue: studentKey },
      ],
    });
    router = TestBed.inject(Router);
  });

  it('sends a visitor to sign in, with the page to come back to', async () => {
    users.sessionAnswered$.next(true);
    await router.navigateByUrl('/grades?unit=fit2004');
    expect(router.url).toBe('/auth');
    expect(TestBed.inject(Location).getState()).toEqual(
      jasmine.objectContaining({ returnTo: '/grades?unit=fit2004' })
    );
  });

  it('remembers the page for a visitor who is signing in already', async () => {
    users.sessionAnswered$.next(true);
    await router.navigateByUrl('/auth');
    await router.navigateByUrl('/grades');
    expect(router.url).toBe('/auth');
    expect(TestBed.inject(Location).getState()).toEqual(
      jasmine.objectContaining({ returnTo: '/grades' })
    );
  });

  it('lets a student in, once the session check has found them', async () => {
    const arrived = router.navigateByUrl('/grades');
    await new Promise((done) => setTimeout(done));
    expect(router.url).toBe('/');
    users.getId = () => 'ann';
    users.sessionAnswered$.next(true);
    await arrived;
    expect(router.url).toBe('/grades');
    expect(studentKey.has).toHaveBeenCalledOnceWith('ann');
  });

  it('asks a student to sign in again when this browser has no key', async () => {
    users.getId = () => 'ann';
    users.sessionAnswered$.next(true);
    studentKey.has.and.resolveTo(false);
    await router.navigateByUrl('/grades');
    expect(router.url).toBe('/auth');
    expect(TestBed.inject(Location).getState()).toEqual(
      jasmine.objectContaining({ returnTo: '/grades' })
    );
  });
});
