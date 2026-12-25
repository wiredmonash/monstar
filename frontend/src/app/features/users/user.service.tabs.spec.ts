import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { environment } from 'environments/environment';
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
  const unauthorized = { status: 401, statusText: 'Unauthorized' };

  /** What this tab sees after another tab signed in, or out with '' */
  const otherTab = (account: string) => {
    localStorage.setItem(KEY, account);
    window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
  };
  const answer = (user: IUser) =>
    httpMock.expectOne(validate).flush({ message: '', data: user });

  beforeEach(() => {
    localStorage.removeItem(KEY);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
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
    httpMock.expectOne(validate).flush(null, unauthorized);
    expect(shown).toEqual([null, first, null]);
  });

  it('shows nobody when it cannot find out whose cookies it has', () => {
    answer(first);
    otherTab('u2');
    httpMock.expectOne(validate).error(new ProgressEvent('error'));
    expect(service.currentUserValue).toBeNull();
  });

  it('believes the server, not a tab that was wrong, and corrects it', () => {
    answer(first);
    otherTab('');
    answer({ ...first });
    // The same user again would make open pages load everything anew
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

  it('asks once, not on every visit, about a session that has expired', () => {
    localStorage.setItem(KEY, 'u1');
    httpMock.expectOne(validate).flush(null, unauthorized);
    document.dispatchEvent(new Event('visibilitychange'));
    httpMock.expectOne(validate).flush(null, unauthorized);
    document.dispatchEvent(new Event('visibilitychange'));
    httpMock.expectNone(validate);
    expect(shown).toEqual([null]);
  });

  it('asks again after the startup check if another tab signed in', () => {
    const startup = httpMock.expectOne(validate);
    otherTab('u2');
    httpMock.expectNone(validate);
    startup.flush(null, unauthorized);
    answer(second);
    expect(shown).toEqual([null, second]);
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

  it('keeps a sign-in here over an older question about another tab', () => {
    answer(first);
    otherTab('');
    const question = httpMock.expectOne(validate);
    service.googleAuthenticate('token').subscribe();
    httpMock.expectOne(signIn).flush({ message: '', data: second });
    question.flush(null, unauthorized);
    expect(service.currentUserValue).toEqual(second);
    expect(localStorage.getItem(KEY)).toBe('u2');
  });

  it('signs in after a while even if the startup check never ends', fakeAsync(() => {
    const startup = httpMock.expectOne(validate);
    service.googleAuthenticate('token').subscribe();
    tick(9_000);
    httpMock.expectNone(signIn);
    tick(2_000);
    httpMock.expectOne(signIn).flush({ message: '', data: second });
    expect(service.sessionChecked()).toBeTrue();
    startup.flush({ message: '', data: first });
    expect(service.currentUserValue).toEqual(second);
  }));
});
