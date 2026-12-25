import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from 'environments/environment';
import { IUser } from './user.schema';
import { UserService } from './user.service';
import { authInterceptor } from './auth.interceptor';

describe('authInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let userService: UserService;
  const v2 = environment.apiV2Url;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    userService = TestBed.inject(UserService);
  });

  afterEach(() => httpMock.verify());

  it('refreshes on 401 then retries the original request (v2 refresh)', () => {
    let result: unknown;
    http.get(`${v2}/units/popular`).subscribe((res) => (result = res));

    // Original request fails with 401.
    httpMock
      .expectOne(`${v2}/units/popular`)
      .flush(null, { status: 401, statusText: 'Unauthorized' });

    // Interceptor calls the v2 refresh endpoint.
    httpMock
      .expectOne(`${v2}/users/refresh`)
      .flush({ message: 'Token refreshed successfully' });

    // Original request is retried and succeeds.
    httpMock.expectOne(`${v2}/units/popular`).flush([{ ok: true }]);

    expect(result).toEqual([{ ok: true }]);
  });

  it('clears the session when the refresh itself fails', () => {
    const clearSpy = spyOn(userService, 'clearSession').and.callThrough();
    let errored = false;

    http
      .get(`${v2}/units/popular`)
      .subscribe({ error: () => (errored = true) });

    httpMock
      .expectOne(`${v2}/units/popular`)
      .flush(null, { status: 401, statusText: 'Unauthorized' });

    // Refresh fails -> session cleared, error propagates, no retry.
    httpMock
      .expectOne(`${v2}/users/refresh`)
      .flush(null, { status: 403, statusText: 'Forbidden' });

    expect(clearSpy).toHaveBeenCalled();
    expect(errored).toBeTrue();
    expect(userService.currentUserValue).toBeNull();
  });

  it('keeps a user who signed in before an older refresh failed', () => {
    const user = { _id: 'u1' } as IUser;
    http.get(`${v2}/units/popular`).subscribe({ error: () => undefined });
    httpMock
      .expectOne(`${v2}/units/popular`)
      .flush(null, { status: 401, statusText: 'Unauthorized' });
    const refresh = httpMock.expectOne(`${v2}/users/refresh`);

    userService.googleAuthenticate('token').subscribe();
    httpMock
      .expectOne(`${v2}/users/google/authenticate`)
      .flush({ message: '', data: user });
    refresh.flush(null, { status: 403, statusText: 'Forbidden' });

    expect(userService.currentUserValue).toEqual(user);
  });

  it('waits for the startup refresh before it signs in', () => {
    const user = { _id: 'u1' } as IUser;
    userService.checkSession();
    userService.googleAuthenticate('token').subscribe();
    httpMock
      .expectOne(`${v2}/users/validate`)
      .flush(null, { status: 401, statusText: 'Unauthorized' });
    const refresh = httpMock.expectOne(`${v2}/users/refresh`);
    httpMock.expectNone(`${v2}/users/google/authenticate`);

    refresh.flush(null, { status: 403, statusText: 'Forbidden' });
    httpMock
      .expectOne(`${v2}/users/google/authenticate`)
      .flush({ message: '', data: user });

    expect(userService.currentUserValue).toEqual(user);
  });

  it('signs in only after the startup check set its own cookies', () => {
    const [user, previous] = [{ _id: 'u1' }, { _id: 'u2' }] as IUser[];
    const signIn = `${v2}/users/google/authenticate`;
    userService.checkSession();
    userService.googleAuthenticate('token').subscribe();
    httpMock
      .expectOne(`${v2}/users/validate`)
      .flush(null, { status: 401, statusText: 'Unauthorized' });
    httpMock.expectOne(`${v2}/users/refresh`).flush({});
    httpMock.expectNone(signIn);

    httpMock
      .expectOne(`${v2}/users/validate`)
      .flush({ message: '', data: previous });
    httpMock.expectOne(signIn).flush({ message: '', data: user });

    expect(userService.currentUserValue).toEqual(user);
  });

  it('does not attempt a refresh for the refresh endpoint itself', () => {
    userService.refreshToken().subscribe({ error: () => undefined });

    // Only one request goes out; the interceptor skips auth endpoints.
    httpMock
      .expectOne(`${v2}/users/refresh`)
      .flush(null, { status: 401, statusText: 'Unauthorized' });
    httpMock.expectNone(`${v2}/users/refresh`);
  });
});
