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
    sessionAnswered$: BehaviorSubject<boolean | undefined>;
    getId: () => string | undefined;
    lastAccount: string | null;
  };
  let studentKey: { has: jasmine.Spy };
  let router: Router;

  beforeEach(() => {
    users = {
      sessionAnswered$: new BehaviorSubject<boolean | undefined>(undefined),
      getId: () => undefined,
      lastAccount: null,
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
          {
            path: 'free-time/:groupId',
            component: PageComponent,
            canActivate: [authGuard],
            data: { openToVisitors: true },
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

  it('lets a visitor see an invite, but asks a student without a key to sign in', async () => {
    users.sessionAnswered$.next(true);
    await router.navigateByUrl('/free-time/group#key');
    expect(router.url).toBe('/free-time/group#key');

    await router.navigateByUrl('/auth');
    users.getId = () => 'ann';
    studentKey.has.and.resolveTo(false);
    await router.navigateByUrl('/free-time/group#key');
    expect(router.url).toBe('/auth');
    expect(TestBed.inject(Location).getState()).toEqual(
      jasmine.objectContaining({ returnTo: '/free-time/group#key' })
    );
  });

  it('lets the last student here stay when the server has no answer', async () => {
    users.lastAccount = 'ann';
    users.sessionAnswered$.next(false);
    await router.navigateByUrl('/grades');
    expect(router.url).toBe('/grades');
    expect(studentKey.has).toHaveBeenCalledOnceWith('ann');
  });

  it('still asks everybody else to sign in when it has none', async () => {
    users.sessionAnswered$.next(false);
    for (const [lastAccount, hasKey] of [
      [null, true],
      ['', true],
      ['ann', false],
    ] as const) {
      users.lastAccount = lastAccount;
      studentKey.has.and.resolveTo(hasKey);
      await router.navigateByUrl('/grades');
      expect(router.url).withContext(`${lastAccount}`).toBe('/auth');
    }
  });
});
