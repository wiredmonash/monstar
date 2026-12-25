import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { csrfInterceptor } from '@shared/csrf.interceptor';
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

  it('restores the session when the session check answers 401', () => {
    const user = { _id: 'u1' } as IUser;
    userService.validateSession().subscribe();

    httpMock
      .expectOne(`${v2}/users/validate`)
      .flush(null, { status: 401, statusText: 'Unauthorized' });
    httpMock.expectOne(`${v2}/users/refresh`).flush({});
    httpMock
      .expectOne(`${v2}/users/validate`)
      .flush({ message: 'Authenticated', data: user });

    expect(userService.currentUserValue).toEqual(user);
  });

  it('gives up when the retried request answers 401 again', () => {
    let status = 0;
    http
      .get(`${v2}/a`)
      .subscribe({ error: (error) => (status = error.status) });

    const unauthorized = { status: 401, statusText: 'Unauthorized' };
    httpMock.expectOne(`${v2}/a`).flush(null, unauthorized);
    httpMock.expectOne(`${v2}/users/refresh`).flush({});
    httpMock.expectOne(`${v2}/a`).flush(null, unauthorized);

    // afterEach verifies that no second refresh went out
    expect(status).toBe(401);
  });

  describe('while signed in', () => {
    const user = { _id: 'u1' } as IUser;
    const unauthorized = { status: 401, statusText: 'Unauthorized' };

    beforeEach(() => {
      userService.validateSession().subscribe();
      httpMock
        .expectOne(`${v2}/users/validate`)
        .flush({ message: 'Authenticated', data: user });
    });

    it('keeps the session when the retried request fails', () => {
      let status = 0;
      userService
        .updateUsername('u1', 'taken')
        .subscribe({ error: (error) => (status = error.status) });

      httpMock.expectOne(`${v2}/users/update/u1`).flush(null, unauthorized);
      httpMock.expectOne(`${v2}/users/refresh`).flush({});
      httpMock
        .expectOne(`${v2}/users/update/u1`)
        .flush(null, { status: 409, statusText: 'Conflict' });

      expect(status).toBe(409);
      expect(userService.currentUserValue).toEqual(user);
    });

    for (const count of [2, 5]) {
      it(`shares one refresh between ${count} parallel 401s`, () => {
        const urls = Array.from({ length: count }, (_, i) => `${v2}/r/${i}`);
        const results: string[] = [];
        const errors: unknown[] = [];
        for (const url of urls) {
          http.get<string>(url).subscribe({
            next: (res) => results.push(res),
            error: (error) => errors.push(error),
          });
        }

        for (const url of urls) {
          httpMock.expectOne(url).flush(null, unauthorized);
        }
        // expectOne fails if a second refresh was sent
        httpMock.expectOne(`${v2}/users/refresh`).flush({});
        expect(errors).toEqual([]);
        for (const url of urls) httpMock.expectOne(url).flush(url);

        expect(results).toEqual(urls);
        expect(userService.currentUserValue).toEqual(user);
      });
    }

    it('finishes the refresh when the request that started it is cancelled', () => {
      const first = http.get(`${v2}/first`).subscribe();
      httpMock.expectOne(`${v2}/first`).flush(null, unauthorized);
      const refresh = httpMock.expectOne(`${v2}/users/refresh`);

      first.unsubscribe();
      // Aborting it could lose the rotated cookies
      expect(refresh.cancelled).toBeFalse();

      let second: unknown;
      http.get(`${v2}/second`).subscribe((res) => (second = res));
      httpMock.expectOne(`${v2}/second`).flush(null, unauthorized);
      refresh.flush({});
      httpMock.expectOne(`${v2}/second`).flush('ok');
      expect(second).toBe('ok');
      httpMock.expectNone(`${v2}/first`);

      // A later 401 can refresh again
      http.get(`${v2}/third`).subscribe();
      httpMock.expectOne(`${v2}/third`).flush(null, unauthorized);
      httpMock.expectOne(`${v2}/users/refresh`).flush({});
      httpMock.expectOne(`${v2}/third`).flush('ok');
    });

    // 401 without a refresh cookie, 403 for a dead one
    for (const rejected of [401, 403]) {
      it(`signs out once and fails every waiting request when the refresh answers ${rejected}`, () => {
        const clearSpy = spyOn(userService, 'clearSession').and.callThrough();
        const statuses: number[] = [];
        const urls = [`${v2}/a`, `${v2}/b`, `${v2}/c`];
        for (const url of urls) {
          http
            .get(url)
            .subscribe({ error: (error) => statuses.push(error.status) });
        }

        for (const url of urls) {
          httpMock.expectOne(url).flush(null, unauthorized);
        }
        httpMock
          .expectOne(`${v2}/users/refresh`)
          .flush(null, { status: rejected, statusText: 'Rejected' });

        expect(statuses).toEqual([rejected, rejected, rejected]);
        expect(clearSpy).toHaveBeenCalledTimes(1);
        expect(userService.currentUserValue).toBeNull();
      });
    }

    it('stays signed out when a failed reaction rolls back', () => {
      const rollback = userService.toggleReaction('r1', 'like');
      http.patch(`${v2}/reaction`, {}).subscribe({ error: rollback });

      httpMock.expectOne(`${v2}/reaction`).flush(null, unauthorized);
      httpMock
        .expectOne(`${v2}/users/refresh`)
        .flush(null, { status: 403, statusText: 'Forbidden' });

      expect(userService.currentUserValue).toBeNull();
    });

    it('keeps the session when the refresh fails without being rejected', () => {
      let status = 0;
      http
        .get(`${v2}/a`)
        .subscribe({ error: (error) => (status = error.status) });
      httpMock.expectOne(`${v2}/a`).flush(null, unauthorized);
      httpMock
        .expectOne(`${v2}/users/refresh`)
        .flush(null, { status: 500, statusText: 'Server Error' });

      expect(status).toBe(500);
      expect(userService.currentUserValue).toEqual(user);
    });
  });
});

describe('authInterceptor behind csrfInterceptor', () => {
  it('fails the request when the CSRF token fetch for the refresh answers 401', () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([csrfInterceptor, authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    const httpMock = TestBed.inject(HttpTestingController);
    const unauthorized = { status: 401, statusText: 'Unauthorized' };
    let status = 0;
    TestBed.inject(HttpClient)
      .get('/a')
      .subscribe({ error: (error) => (status = error.status) });

    httpMock.expectOne('/a').flush(null, unauthorized);
    httpMock
      .expectOne(`${environment.apiUrl}/csrf-token`)
      .flush(null, unauthorized);

    // Without the skip, the fetch waits for the refresh that waits for it
    expect(status).toBe(401);
    httpMock.verify();
  });
});
