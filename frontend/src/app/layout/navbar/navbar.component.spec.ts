import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { UserService } from '@features/users/user.service';
import { NavbarComponent } from './navbar.component';

describe('NavbarComponent', () => {
  it('shows the profile icon once it knows who is signed in', () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    TestBed.inject(UserService).checkSession();
    const fixture = TestBed.createComponent(NavbarComponent);
    const page: HTMLElement = fixture.nativeElement;
    const isShown = () =>
      page
        .querySelector('.profile')
        ?.checkVisibility({ visibilityProperty: true });
    fixture.detectChanges();
    expect(isShown()).toBeFalse();

    TestBed.inject(HttpTestingController)
      .expectOne((req) => req.url.endsWith('/users/validate'))
      .flush({ message: 'Not authenticated', data: null });
    fixture.detectChanges();
    expect(isShown()).toBeTrue();
  });

  it('keeps "Clear all" in reach when clearing notifications fails', () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    TestBed.inject(UserService).validateSession().subscribe();
    http
      .expectOne((req) => req.url.endsWith('/users/validate'))
      .flush({ message: 'Authenticated', data: { _id: 'u1' } });

    const fixture = TestBed.createComponent(NavbarComponent);
    const page: HTMLElement = fixture.nativeElement;
    const find = (selector: string) => {
      const found = page.querySelector<HTMLElement>(selector);
      if (!found) throw new Error(`No ${selector}`);
      return found;
    };
    const loadOne = () => {
      http
        .expectOne((req) => req.url.endsWith('/notifications/user/u1'))
        .flush([
          {
            _id: 'n1',
            data: {
              message: 'anika liked your review on FIT2004',
              user: { username: 'anika', profileImg: 'data:,' },
            },
          },
        ]);
      fixture.detectChanges();
    };
    fixture.detectChanges();
    loadOne();
    find('.bell').click();
    fixture.detectChanges();
    find('.clear').click();
    http
      .expectOne((req) => req.method !== 'GET')
      .flush(null, { status: 500, statusText: 'Server Error' });
    loadOne();

    const toast = find('.p-toast-message-error').getBoundingClientRect();
    const clear = find('.clear').getBoundingClientRect();
    expect(toast.top).toBeGreaterThan(clear.bottom);
  });
});
