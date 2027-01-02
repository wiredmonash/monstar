import { Location } from '@angular/common';
import { CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ReviewService } from '@features/reviews/review.service';
import { of } from 'rxjs';
import { UserService } from '../user.service';
import { AuthGoogleButtonComponent } from './auth-google-button/auth-google-button.component';
import { GoogleAuthButtonService } from './auth-google-button/google-auth-button.service';
import { AuthComponent } from './auth.component';

describe('AuthComponent after signing in', () => {
  const signIn = async (state?: object) => {
    TestBed.configureTestingModule({
      imports: [NoopAnimationsModule],
      providers: [
        provideRouter([
          { path: 'auth', component: AuthComponent },
          { path: '**', children: [] },
        ]),
        { provide: ReviewService, useValue: { getMostLiked: () => of([]) } },
        {
          provide: UserService,
          useValue: {
            getId: () => undefined,
            googleAuthenticate: () => of({}),
            sessionAnswered$: of(true),
          },
        },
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
    const harness = await RouterTestingHarness.create('/start');
    await TestBed.inject(Router).navigateByUrl('/auth', { state });
    harness.detectChanges();
    harness.routeDebugElement?.componentInstance.onGoogleCredential('token');
    await harness.fixture.whenStable();
    return TestBed.inject(Location);
  };

  it('opens the unit list', async () => {
    expect((await signIn()).path()).toBe('/list');
  });

  it('returns to the review form, which can still go back', async () => {
    const location = await signIn({
      returnTo: '/unit/fit1045/review',
      back: true,
    });

    expect(location.path()).toBe('/unit/fit1045/review');
    expect(location.getState()).toEqual(
      jasmine.objectContaining({ back: true })
    );
    location.back();
    expect(location.path()).toBe('/start');
  });
});
