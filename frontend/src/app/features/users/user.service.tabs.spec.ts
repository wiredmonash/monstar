import {
  HttpClient,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { environment } from 'environments/environment';
import { authInterceptor } from './auth.interceptor';
import { StudentKeyService } from './student-key.service';
import { IUser } from './user.schema';
import { UserService } from './user.service';

const KEY = 'signedInAccount';
const [first, second] = [{ _id: 'u1' }, { _id: 'u2' }] as IUser[];

describe('UserService with other tabs', () => {
  let service: UserService;
  let httpMock: HttpTestingController;
  let shown: (IUser | null)[];
  const validate = `${environment.apiV2Url}/users/validate`;
  const signIn = `${environment.apiV2Url}/users/google/authenticate`;
  const refresh = `${environment.apiV2Url}/users/refresh`;
  const reviews = `${environment.apiV2Url}/reviews`;
  const units = `${environment.apiV2Url}/units`;
  const unauthorized = { status: 401, statusText: 'Unauthorized' };

  const otherTab = (account: string) => {
    localStorage.setItem(KEY, account);
    window.dispatchEvent(
      new StorageEvent('storage', { key: KEY, newValue: account })
    );
  };
  const answer = (user: IUser) =>
    httpMock.expectOne(validate).flush({ message: '', data: user });

  const answerNobody = () => {
    httpMock.expectOne(validate).flush(null, unauthorized);
    httpMock.expectOne(refresh).flush(null, unauthorized);
  };

  beforeEach(() => {
    localStorage.removeItem(KEY);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        {
          provide: StudentKeyService,
          useValue: { signedIn: () => Promise.resolve() },
        },
      ],
    });
    service = TestBed.inject(UserService);
    httpMock = TestBed.inject(HttpTestingController);
    shown = [];
    service.currentUser$.subscribe((user) => shown.push(user));
    service.checkSession();
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.removeItem(KEY);
  });

  it('tells other tabs who signed in and out', () => {
    answer(first);
    expect(localStorage.getItem(KEY)).toBe('u1');
    service.logout().subscribe();
    httpMock
      .expectOne(`${environment.apiV2Url}/users/logout`)
      .flush({ message: '' });
    expect(localStorage.getItem(KEY)).toBe('');
  });

  it('shows the account another tab signed in with', () => {
    answer(first);
    otherTab('u2');
    answer(second);
    expect(shown).toEqual([null, first, second]);
  });

  it('shows nobody after another tab signed out', () => {
    answer(first);
    otherTab('');
    answerNobody();
    expect(shown).toEqual([null, first, null]);
    expect(localStorage.getItem(KEY)).toBe('');
  });

  it('shows nobody when it cannot find out whose cookies it has', () => {
    answer(first);
    otherTab('u2');
    httpMock.expectOne(validate).error(new ProgressEvent('error'));
    expect(service.currentUserValue).toBeNull();

    expect(localStorage.getItem(KEY)).toBe('u2');
    document.dispatchEvent(new Event('visibilitychange'));
    answer(second);
    expect(service.currentUserValue).toEqual(second);
  });

  it('believes the server, not a tab that was wrong, and corrects it', () => {
    answer(first);
    otherTab('');
    answer({ ...first });
    expect(shown).toEqual([null, first]);
    expect(localStorage.getItem(KEY)).toBe('u1');
  });

  it('asks nothing when the account is the one it shows', () => {
    answer(first);
    otherTab('u1');
    document.dispatchEvent(new Event('visibilitychange'));
    httpMock.expectNone(validate);
    expect(shown).toEqual([null, first]);
  });

  it('notices a change it slept through once it is visible again', () => {
    answer(first);
    localStorage.setItem(KEY, 'u2');
    document.dispatchEvent(new Event('visibilitychange'));
    answer(second);
    expect(service.currentUserValue).toEqual(second);
  });

  it('confirms no account until the server has said whose cookies it has', fakeAsync(() => {
    const confirmed: (string | null)[] = [];
    service.confirmedAccount$.subscribe((id) => confirmed.push(id));
    const news = () => confirmed.splice(0);
    answer(first);
    expect(news()).toEqual(['u1']);
    otherTab('u2');
    expect(news()).toEqual([null]);
    answer(second);
    expect(news()).toEqual(['u2']);

    otherTab('');
    answer({ ...second });
    expect(news()).toEqual([null, 'u2']);

    localStorage.setItem(KEY, 'u1');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(news()).toEqual([null]);
    answer(first);
    expect(news()).toEqual(['u1']);

    otherTab('');
    service.googleAuthenticate('token').subscribe();
    httpMock.expectOne(signIn).flush({ message: '', data: second });
    tick();
    answer(first);
    expect(news()).toEqual([null, 'u2']);

    service.googleAuthenticate('token').subscribe();
    httpMock.expectOne(signIn).flush({ message: '', data: second });
    tick();
    expect(news()).toEqual([null, 'u2']);

    otherTab('');
    httpMock
      .expectOne(validate)
      .flush(null, { status: 403, statusText: 'Forbidden' });
    expect(news()).toEqual([null]);
    tick(30_000);
  }));

  it('asks again on the next visit if the startup check had no answer', () => {
    const confirmed: (string | null)[] = [];
    service.confirmedAccount$.subscribe((id) => confirmed.push(id));
    const comeBack = () =>
      document.dispatchEvent(new Event('visibilitychange'));
    localStorage.setItem(KEY, 'u1');
    httpMock.expectOne(validate).error(new ProgressEvent('error'));
    comeBack();
    httpMock.expectOne(validate).error(new ProgressEvent('error'));
    expect(confirmed).toEqual([]);
    comeBack();
    answer(first);
    expect(confirmed).toEqual(['u1']);
  });

  it('does not keep asking about a session that has expired', () => {
    localStorage.setItem(KEY, 'u1');
    answerNobody();
    expect(localStorage.getItem(KEY)).toBe('');
    document.dispatchEvent(new Event('visibilitychange'));
    httpMock.expectNone(validate);
    expect(shown).toEqual([null]);
  });

  it('notes that nobody is signed in when the cookies are gone', () => {
    localStorage.setItem(KEY, 'u1');
    httpMock.expectOne(validate).flush({ message: '', data: null });
    expect(localStorage.getItem(KEY)).toBe('');
    document.dispatchEvent(new Event('visibilitychange'));
    httpMock.expectNone(validate);
    expect(shown).toEqual([null]);
  });

  it('shows nobody and stops asking after another tab signed out', fakeAsync(() => {
    answer(first);
    otherTab('');
    httpMock.expectOne(validate).flush({ message: '', data: null });
    expect(shown).toEqual([null, first, null]);
    expect(localStorage.getItem(KEY)).toBe('');
    tick(60_000);
    httpMock.expectNone(validate);
  }));

  it('shows nobody and stops asking once the account is deleted', fakeAsync(() => {
    answer(first);
    otherTab('');
    httpMock
      .expectOne(validate)
      .flush(null, { status: 404, statusText: 'Not Found' });
    expect(service.currentUserValue).toBeNull();
    tick(60_000);
    httpMock.expectNone(validate);
  }));

  it('waits for the new answer when an older question fails', () => {
    let answered: boolean | undefined;
    service.sessionAnswered$.subscribe((value) => (answered = value));
    const startup = httpMock.expectOne(validate);
    otherTab('u2');
    startup.error(new ProgressEvent('error'));
    expect(answered).toBeUndefined();
    answer(second);
    expect(answered).toBeTrue();
  });

  it('does not hide a sign-in elsewhere behind a startup answer of nobody', () => {
    const startup = httpMock.expectOne(validate);
    otherTab('u2');
    startup.flush({ message: '', data: null });
    expect(localStorage.getItem(KEY)).toBe('u2');
    answer(second);
    expect(service.currentUserValue).toEqual(second);
  });

  it('asks again after the startup check if another tab signed in', () => {
    const startup = httpMock.expectOne(validate);
    otherTab('u2');
    httpMock.expectNone(validate);
    startup.flush(null, unauthorized);
    httpMock.expectOne(refresh).flush(null, unauthorized);
    answer(second);
    expect(service.currentUserValue).toEqual(second);
  });

  it('asks again if the startup check brings the account from before', () => {
    const startup = httpMock.expectOne(validate);
    otherTab('u2');
    startup.flush({ message: '', data: first });
    expect(localStorage.getItem(KEY)).toBe('u2');
    document.dispatchEvent(new Event('visibilitychange'));
    httpMock.match(validate).forEach((question) => {
      if (!question.cancelled) question.flush({ message: '', data: second });
    });
    expect(service.currentUserValue).toEqual(second);
    expect(localStorage.getItem(KEY)).toBe('u2');
  });

  it('notices a sign-in that this tab has just written over', () => {
    answer(first);
    const event = { key: KEY, newValue: 'u2' };
    window.dispatchEvent(new StorageEvent('storage', event));
    answer(second);
    expect(service.currentUserValue).toEqual(second);
    expect(localStorage.getItem(KEY)).toBe('u2');
  });

  it('keeps asking while it stays visible and nothing answers', fakeAsync(() => {
    answer(first);
    otherTab('u2');
    const hanging = httpMock.expectOne(validate);
    tick(15_000);
    expect(hanging.cancelled).toBeFalse();
    tick(5_000);
    expect(hanging.cancelled).toBeTrue();
    expect(service.currentUserValue).toBeNull();

    tick(30_000);
    httpMock
      .expectOne(validate)
      .flush(null, { status: 500, statusText: 'Server Error' });
    tick(30_000);
    answer(second);
    expect(service.currentUserValue).toEqual(second);
    expect(localStorage.getItem(KEY)).toBe('u2');
    tick(60_000);
    httpMock.expectNone(validate);
  }));

  it('tells other tabs of a sign-out while it does not know the account', () => {
    answer(first);
    otherTab('u2');
    httpMock.expectOne(validate).error(new ProgressEvent('error'));
    service.logout().subscribe();
    httpMock
      .expectOne(`${environment.apiV2Url}/users/logout`)
      .flush({ message: '' });
    expect(localStorage.getItem(KEY)).toBe('');
  });

  it('follows another tab even if the startup check never ends', fakeAsync(() => {
    const startup = httpMock.expectOne(validate);
    otherTab('u2');
    tick(20_000);
    answer(second);
    startup.flush({ message: '', data: first });
    expect(service.currentUserValue).toEqual(second);
    expect(localStorage.getItem(KEY)).toBe('u2');
  }));

  it('does not repeat a post as the account another tab signed in with', () => {
    answer(first);
    const http = TestBed.inject(HttpClient);
    let failed = false;
    http.post(reviews, {}).subscribe({ error: () => (failed = true) });
    httpMock.expectOne(reviews).flush(null, unauthorized);
    otherTab('u2');
    answer(second);
    httpMock.expectOne(refresh).flush({});
    httpMock.expectNone(reviews);
    expect(failed).toBeTrue();
  });

  it('does not repeat it either when its 401 comes after the refresh', () => {
    answer(first);
    const http = TestBed.inject(HttpClient);
    let failed = false;
    http.post(reviews, {}).subscribe({ error: () => (failed = true) });
    const late = httpMock.expectOne(reviews);
    http.get(units).subscribe();
    httpMock.expectOne(units).flush(null, unauthorized);
    httpMock.expectOne(refresh).flush({});
    httpMock.expectOne(units).flush([]);
    otherTab('u2');
    answer(second);
    late.flush(null, unauthorized);
    httpMock.expectNone(reviews);
    expect(failed).toBeTrue();
  });

  it('uses only the newest answer when tabs keep changing the account', () => {
    answer(first);
    otherTab('u2');
    const old = httpMock.expectOne(validate);
    otherTab('u3');
    answer({ _id: 'u3' } as IUser);
    expect(old.cancelled).toBeTrue();
    expect(service.getId()).toBe('u3');
  });

  it('keeps a sign-in here over an older question about another tab', fakeAsync(() => {
    answer(first);
    otherTab('');
    const question = httpMock.expectOne(validate);
    service.googleAuthenticate('token').subscribe();
    httpMock.expectOne(signIn).flush({ message: '', data: second });
    tick();
    question.flush(null, unauthorized);
    httpMock.expectOne(refresh).flush({});
    answer(second);
    expect(service.currentUserValue).toEqual(second);
    expect(localStorage.getItem(KEY)).toBe('u2');
  }));

  it('signs in after a while even if the startup check never ends', fakeAsync(() => {
    let answered: boolean | undefined;
    service.sessionAnswered$.subscribe((value) => (answered = value));
    const startup = httpMock.expectOne(validate);
    service.googleAuthenticate('token').subscribe();
    tick(9_000);
    httpMock.expectNone(signIn);
    tick(2_000);
    httpMock.expectOne(signIn).flush({ message: '', data: second });
    tick();
    expect(answered).toBeTrue();
    startup.flush({ message: '', data: first });
    expect(service.currentUserValue).toEqual(second);
  }));
});
