import { Location } from '@angular/common';
import { CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { ReviewService } from '@features/reviews/review.service';
import {
  BehaviorSubject,
  defer,
  Observable,
  of,
  Subject,
  throwError,
} from 'rxjs';
import { StudentKeyService } from '../student-key.service';
import { UserService } from '../user.service';
import { AuthGoogleButtonComponent } from './auth-google-button/auth-google-button.component';
import { GoogleAuthButtonService } from './auth-google-button/google-auth-button.service';
import { AuthComponent } from './auth.component';

describe('AuthComponent', () => {
  const sessionAnswered$ = new BehaviorSubject<boolean | undefined>(true);

  function create(answer: Observable<object>, userId?: string, hasKey = false) {
    TestBed.configureTestingModule({
      imports: [AuthComponent, NoopAnimationsModule],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: ReviewService, useValue: { getMostLiked: () => of([]) } },
        {
          provide: UserService,
          useValue: {
            getId: () => userId,
            googleAuthenticate: () => answer,
            sessionAnswered$,
          },
        },
        { provide: StudentKeyService, useValue: { has: async () => hasKey } },
        {
          provide: GoogleAuthButtonService,
          useValue: { signingIn: signal(false) },
        },
      ],
    });
    TestBed.overrideComponent(AuthComponent, {
      remove: { imports: [AuthGoogleButtonComponent] },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    const fixture = TestBed.createComponent(AuthComponent);
    fixture.detectChanges();
    return fixture;
  }

  const isBusy = () => TestBed.inject(GoogleAuthButtonService).signingIn();

  it('goes back to the page that asked for it, or else to the list', async () => {
    const fixture = create(of({}));
    const router = TestBed.inject(Router);
    for (const { returnTo, page } of [
      { returnTo: '/grades', page: '/grades' },
      { returnTo: undefined, page: '/list' },
    ]) {
      await router.navigateByUrl('/auth', { state: { returnTo } });
      fixture.componentInstance.onGoogleCredential('token');
      await fixture.whenStable();
      expect(router.url).toBe(page);
    }
  });

  it('is skipped by Back once the student has signed in', async () => {
    const fixture = create(of({}));
    const router = TestBed.inject(Router);
    const location = TestBed.inject(Location);
    for (const returnTo of ['/grades', undefined]) {
      await router.navigateByUrl('/about');
      await router.navigateByUrl('/auth', { state: { returnTo } });
      fixture.componentInstance.onGoogleCredential('token');
      await fixture.whenStable();
      location.back();
      expect(location.path()).toBe('/about');
    }
  });

  it('says which page signing in is for when that page asked for it', () => {
    const fixture = create(of({}));
    const { nativeElement } = fixture;
    expect(nativeElement.textContent).toContain('Wanna sign in?');
    for (const { returnTo, name } of [
      { returnTo: '/grades', name: 'Grades' },
      { returnTo: '/free-time/group#key', name: 'Free time' },
    ]) {
      TestBed.inject(Location).replaceState('/auth', '', { returnTo });
      fixture.detectChanges();
      expect(nativeElement.textContent).toContain(`Sign in to use ${name}`);
    }
  });

  it('stays where the student went while it was signing them in', async () => {
    const answer = new Subject<object>();
    const fixture = create(answer);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/auth');
    fixture.componentInstance.onGoogleCredential('token');
    await router.navigateByUrl('/grades');
    answer.next({});
    await fixture.whenStable();
    expect(router.url).toBe('/grades');
    expect(isBusy()).toBeFalse();
  });

  it('signs in once at a time, until the next page is there', async () => {
    const answers: Subject<object>[] = [];
    const fixture = create(
      defer(() => {
        const answer = new Subject<object>();
        answers.push(answer);
        return answer;
      })
    );
    const page = fixture.componentInstance;
    await TestBed.inject(Router).navigateByUrl('/auth');

    page.onGoogleCredential('token');
    page.onGoogleCredential('token');
    expect(answers.length).toBe(1);
    expect(isBusy()).toBeTrue();

    answers[0].error(new Error('500'));
    expect(isBusy()).toBeFalse();

    page.onGoogleCredential('token');
    answers[1].next({});
    page.onGoogleCredential('token');
    expect(answers.length).toBe(2);
    expect(isBusy()).toBeTrue();

    await fixture.whenStable();
    expect(isBusy()).toBeFalse();
  });

  it('is still signing in when the student leaves and comes back', async () => {
    const answer = new Subject<object>();
    let asked = 0;
    const fixture = create(
      defer(() => {
        asked++;
        return answer;
      })
    );
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/auth');
    fixture.componentInstance.onGoogleCredential('token');
    fixture.destroy();

    const again = TestBed.createComponent(AuthComponent);
    again.componentInstance.onGoogleCredential('token');
    expect(asked).toBe(1);

    answer.next({});
    await again.whenStable();
    expect(router.url).toBe('/list');
  });

  it('tells a student who is signed in why they are asked again', async () => {
    const fixture = create(of({}), 'ann');
    const { nativeElement } = fixture;
    const reason = 'To unlock your marks and timetable in this browser';
    expect(nativeElement.textContent).toContain(reason);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(nativeElement.textContent).toContain(reason);
    expect(nativeElement.textContent).not.toContain('Wanna sign in?');
  });

  it('says so too when it opens before the session check has ended', async () => {
    sessionAnswered$.next(undefined);
    const fixture = create(of({}));
    spyOn(TestBed.inject(UserService), 'getId').and.returnValue('ann');
    sessionAnswered$.next(true);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      'To unlock your marks and timetable in this browser'
    );
  });

  it('does not talk of locked marks when this browser has the key', async () => {
    const fixture = create(of({}), 'ann', true);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Wanna sign in?');
  });

  it('shows a message when signing in fails', () => {
    const fixture = create(throwError(() => new Error('403')));

    fixture.componentInstance.onGoogleCredential('token');
    fixture.detectChanges();

    const toast = fixture.nativeElement.querySelector('.p-toast-message-error');
    expect(toast?.textContent).toContain('Error signing in');
  });
});
