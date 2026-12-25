import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { IUser } from '@features/users/user.schema';
import { UserService } from '@features/users/user.service';
import { NavbarComponent } from './navbar.component';

describe('NavbarComponent', () => {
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
      .flush({ message: 'Authenticated', data: { _id: 'u1' } as IUser });

    const fixture = TestBed.createComponent(NavbarComponent);
    const page: HTMLElement = fixture.nativeElement;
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
    page.querySelector<HTMLElement>('.bell')!.click();
    fixture.detectChanges();
    page.querySelector<HTMLElement>('.clear')!.click();
    http
      .expectOne((req) => req.method !== 'GET')
      .flush(null, { status: 500, statusText: 'Server Error' });
    loadOne();

    const toast = page.querySelector('.p-toast-message-error')!;
    const clear = page.querySelector('.clear')!;
    expect(toast.getBoundingClientRect().top).toBeGreaterThan(
      clear.getBoundingClientRect().bottom
    );
  });
});
