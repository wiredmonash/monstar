import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { ReviewService } from '@features/reviews/review.service';
import { of, throwError } from 'rxjs';
import { UserService } from '../user.service';
import { AuthGoogleButtonComponent } from './auth-google-button/auth-google-button.component';
import { AuthComponent } from './auth.component';

describe('AuthComponent', () => {
  it('shows a message when signing in fails', () => {
    TestBed.configureTestingModule({
      imports: [AuthComponent, NoopAnimationsModule],
      providers: [
        provideRouter([]),
        { provide: ReviewService, useValue: { getMostLiked: () => of([]) } },
        {
          provide: UserService,
          useValue: {
            googleAuthenticate: () => throwError(() => new Error('403')),
          },
        },
      ],
    });
    TestBed.overrideComponent(AuthComponent, {
      remove: { imports: [AuthGoogleButtonComponent] },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    const fixture = TestBed.createComponent(AuthComponent);
    fixture.detectChanges();

    fixture.componentInstance.onGoogleCredential('token');
    fixture.detectChanges();

    const toast = fixture.nativeElement.querySelector('.p-toast-message-error');
    expect(toast?.textContent).toContain('Error signing in');
  });
});
