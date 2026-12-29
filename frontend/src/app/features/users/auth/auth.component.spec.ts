import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { ReviewService } from '@features/reviews/review.service';
import { Observable, of, throwError } from 'rxjs';
import { UserService } from '../user.service';
import { AuthGoogleButtonComponent } from './auth-google-button/auth-google-button.component';
import { AuthComponent } from './auth.component';

describe('AuthComponent', () => {
  function create(answer: Observable<object>) {
    TestBed.configureTestingModule({
      imports: [AuthComponent, NoopAnimationsModule],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: ReviewService, useValue: { getMostLiked: () => of([]) } },
        {
          provide: UserService,
          useValue: { googleAuthenticate: () => answer },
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

  it('shows a message when signing in fails', () => {
    const fixture = create(throwError(() => new Error('403')));

    fixture.componentInstance.onGoogleCredential('token');
    fixture.detectChanges();

    const toast = fixture.nativeElement.querySelector('.p-toast-message-error');
    expect(toast?.textContent).toContain('Error signing in');
  });
});
