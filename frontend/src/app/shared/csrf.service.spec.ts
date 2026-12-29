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
import { csrfInterceptor } from './csrf.interceptor';

describe('CsrfService', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  const tokenUrl = `${environment.apiUrl}/csrf-token`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([csrfInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('shares one token fetch between parallel writes', () => {
    const errors: unknown[] = [];
    for (const url of ['/a', '/b']) {
      http.delete(url).subscribe({ error: (error) => errors.push(error) });
    }

    httpMock.expectOne(tokenUrl).flush({ csrfToken: 't1' });

    expect(errors).toEqual([]);
    for (const url of ['/a', '/b']) {
      const write = httpMock.expectOne(url);
      expect(write.request.headers.get('X-CSRF-Token')).toBe('t1');
      write.flush(null);
    }
  });

  it('lets later writes through when the write that started the fetch is cancelled', () => {
    http.delete('/a').subscribe().unsubscribe();

    let error: unknown;
    http.delete('/b').subscribe({ error: (e) => (error = e) });
    httpMock
      .match(tokenUrl)
      .filter((req) => !req.cancelled)
      .forEach((req) => req.flush({ csrfToken: 't1' }));

    expect(error).toBeUndefined();
    httpMock.expectOne('/b').flush(null);
    httpMock.expectNone('/a');
  });

  it('fails every waiting write when the fetch fails, then fetches again', () => {
    const statuses: number[] = [];
    for (const url of ['/a', '/b']) {
      http
        .delete(url)
        .subscribe({ error: (error) => statuses.push(error.status) });
    }
    httpMock
      .expectOne(tokenUrl)
      .flush(null, { status: 500, statusText: 'Server Error' });
    expect(statuses).toEqual([500, 500]);

    http.delete('/c').subscribe();
    httpMock.expectOne(tokenUrl).flush({ csrfToken: 't2' });
    httpMock.expectOne('/c').flush(null);
  });

  it('replaces a stale token and sends the write again', () => {
    http.delete('/a').subscribe();
    httpMock.expectOne(tokenUrl).flush({ csrfToken: 'old' });
    httpMock
      .expectOne('/a')
      .flush(
        { message: 'invalid csrf token' },
        { status: 403, statusText: 'Forbidden' }
      );
    httpMock.expectOne(tokenUrl).flush({ csrfToken: 'new' });

    const retry = httpMock.expectOne('/a');
    expect(retry.request.headers.get('X-CSRF-Token')).toBe('new');
    retry.flush(null);
  });
});
