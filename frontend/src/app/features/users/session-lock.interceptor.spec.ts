import {
  HttpClient,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from 'environments/environment';
import { authInterceptor } from './auth.interceptor';
import {
  MAX_SESSION_WAIT,
  sessionLockInterceptor,
} from './session-lock.interceptor';

const LOCK = 'session-cookies';

describe('sessionLockInterceptor', () => {
  const users = `${environment.apiV2Url}/users`;
  const realSetTimeout = window.setTimeout.bind(window);
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let freeOtherTab: () => void;

  /** Lets the browser hand over locks, which takes more than a microtask */
  const settle = () => new Promise((done) => realSetTimeout(done, 60));
  const heldLocks = async () => (await navigator.locks.query()).held?.length;

  /** Holds the lock as another tab would; resolves once it has it */
  const otherTabHoldsLock = () =>
    new Promise<void>((ready) => {
      navigator.locks
        .request(LOCK, () => {
          ready();
          return new Promise<void>((free) => (freeOtherTab = free));
        })
        .catch(() => {}); // Taken from it
    });

  beforeEach(() => {
    freeOtherTab = () => {};
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(
          withInterceptors([authInterceptor, sessionLockInterceptor])
        ),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(async () => {
    freeOtherTab();
    await settle();
    expect(await heldLocks()).toBe(0);
    httpMock.verify();
  });

  const requests: [string, string][] = [
    ['POST', 'google/authenticate'],
    ['POST', 'refresh'],
    ['POST', 'logout'],
    ['DELETE', 'delete/u1'],
  ];
  requests.forEach(([method, path]) =>
    it(`makes ${path} wait for the session request of another tab`, async () => {
      await otherTabHoldsLock();
      let done = false;
      http
        .request(method, `${users}/${path}`)
        .subscribe({ complete: () => (done = true) });
      await settle();
      httpMock.expectNone(`${users}/${path}`);

      freeOtherTab();
      await settle();
      const request = httpMock.expectOne(`${users}/${path}`);
      expect(await heldLocks()).toBe(1);
      request.flush({});
      expect(done).toBeTrue();
    })
  );

  it('lets other requests through', async () => {
    await otherTabHoldsLock();
    http.get(`${users}/validate`).subscribe();
    httpMock.expectOne(`${users}/validate`).flush({});
  });

  it('refreshes the tokens for a logout without waiting for itself', async () => {
    let done = false;
    http
      .post(`${users}/logout`, {})
      .subscribe({ complete: () => (done = true) });
    await settle();
    httpMock
      .expectOne(`${users}/logout`)
      .flush(null, { status: 401, statusText: 'Unauthorized' });
    await settle();
    httpMock.expectOne(`${users}/refresh`).flush({});
    await settle();
    httpMock.expectOne(`${users}/logout`).flush({});
    expect(done).toBeTrue();
  });

  it('does not send a request that was cancelled while it waited', async () => {
    await otherTabHoldsLock();
    http.post(`${users}/logout`, {}).subscribe().unsubscribe();
    freeOtherTab();
    await settle();
    httpMock.expectNone(`${users}/logout`);
  });

  it('goes ahead when a frozen tab never frees the lock', async () => {
    spyOn(window, 'setTimeout').and.callFake(((run: () => void, ms: number) =>
      realSetTimeout(run, ms === MAX_SESSION_WAIT ? 1 : ms)) as never);
    await otherTabHoldsLock();
    http.post(`${users}/google/authenticate`, {}).subscribe();
    await settle();
    httpMock.expectOne(`${users}/google/authenticate`).flush({});
  });

  it('goes ahead when the browser refuses the lock', async () => {
    spyOn(navigator.locks, 'request').and.rejectWith(new Error('refused'));
    http.post(`${users}/refresh`, {}).subscribe();
    await settle();
    httpMock.expectOne(`${users}/refresh`).flush({});
  });

  it('sends requests straight away without the Web Locks API', () => {
    const locks = spyOnProperty(navigator, 'locks').and.returnValue(
      undefined as never
    );
    http.post(`${users}/refresh`, {}).subscribe();
    httpMock.expectOne(`${users}/refresh`).flush({});
    locks.and.callThrough();
  });
});
