import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { finalize } from 'rxjs';
import { IUser } from './user.schema';
import { environment } from 'environments/environment';
import { ACCOUNT_KEY, UserService } from './user.service';

const user = { _id: 'u1', email: 'a@student.monash.edu' } as IUser;
const other = { _id: 'u2', email: 'b@student.monash.edu' } as IUser;

describe('UserService session state', () => {
  let service: UserService;
  let httpMock: HttpTestingController;
  const v2 = environment.apiV2Url;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(UserService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  function validateAs(id: string) {
    service.validateSession().subscribe();
    httpMock
      .expectOne(`${v2}/users/validate`)
      .flush({ message: 'Authenticated', data: { ...user, _id: id } });
  }

  it('tells other tabs who signed in and out, and only then', () => {
    const account = () => localStorage.getItem(ACCOUNT_KEY);
    service.clearSession();
    expect(account()).toBeNull();
    validateAs('u1');
    expect(account()).toBe('u1');

    // Another tab signed in since. A change to this tab's old user is no news.
    localStorage.setItem(ACCOUNT_KEY, 'u2');
    validateAs('u1');
    expect(account()).toBe('u2');

    service.logout().subscribe();
    httpMock.expectOne(`${v2}/users/logout`).flush({ message: '' });
    expect(account()).toBe('');
  });

  it('tells other tabs that it lost its session, so that they ask the server', () => {
    validateAs('u1');
    service.clearSession();
    expect(localStorage.getItem(ACCOUNT_KEY)).toBe('');
  });

  it('leaves no old account behind when the browser will not save', () => {
    validateAs('u1');
    spyOn(Storage.prototype, 'setItem').and.throwError('full');
    validateAs('u2');
    expect(localStorage.getItem(ACCOUNT_KEY)).toBeNull();
  });

  it('populates current user on a successful validate (initialization)', () => {
    service.validateSession().subscribe();
    httpMock
      .expectOne(`${v2}/users/validate`)
      .flush({ message: 'Authenticated', data: user });

    expect(service.currentUserValue).toEqual(user);
  });

  it('clears current user when the backend answers that nobody is signed in', () => {
    service.validateSession().subscribe();
    httpMock
      .expectOne(`${v2}/users/validate`)
      .flush({ message: 'Authenticated', data: user });
    expect(service.currentUserValue).toEqual(user);

    service.validateSession().subscribe();
    httpMock
      .expectOne(`${v2}/users/validate`)
      .flush({ message: 'Not authenticated', data: null });

    expect(service.currentUserValue).toBeNull();
  });

  it('leaves current user null when validation fails', () => {
    const emitted: unknown[] = [];
    let status = 0;
    service.validateSession().subscribe({
      next: (value) => emitted.push(value),
      error: (error) => (status = error.status),
    });
    httpMock
      .expectOne(`${v2}/users/validate`)
      .flush(null, { status: 401, statusText: 'Unauthorized' });

    // Without these, a swallowed error would look like a pass
    expect(status).toBe(401);
    expect(emitted).toEqual([]);
    expect(service.currentUserValue).toBeNull();
  });

  it('has the user by the time the startup check counts as done', () => {
    let checkedBeforeUser = true;
    service.currentUser$.subscribe((current) => {
      if (current) checkedBeforeUser = service.sessionChecked();
    });
    service.checkSession();
    httpMock
      .expectOne(`${v2}/users/validate`)
      .flush({ message: 'Authenticated', data: user });

    expect(checkedBeforeUser).toBeFalse();
    expect(service.sessionChecked()).toBeTrue();
  });

  it('counts a failed startup check as done', () => {
    service.checkSession();
    httpMock
      .expectOne(`${v2}/users/validate`)
      .flush(null, { status: 401, statusText: 'Unauthorized' });

    expect(service.sessionChecked()).toBeTrue();
    expect(service.currentUserValue).toBeNull();
  });

  describe('when someone signs in or out while a check is running', () => {
    const validate = `${v2}/users/validate`;
    const signIn = `${v2}/users/google/authenticate`;

    it('signs in only after the startup check found another account', () => {
      service.checkSession();
      service.googleAuthenticate('token').subscribe();
      httpMock.expectNone(signIn);

      httpMock.expectOne(validate).flush({ message: '', data: other });
      httpMock.expectOne(signIn).flush({ message: '', data: user });

      expect(service.currentUserValue).toEqual(user);
    });

    it('signs in only after the startup check failed', () => {
      service.checkSession();
      service.googleAuthenticate('token').subscribe();
      httpMock.expectNone(signIn);

      httpMock
        .expectOne(validate)
        .flush(null, { status: 401, statusText: 'Unauthorized' });
      httpMock.expectOne(signIn).flush({ message: '', data: user });

      expect(service.currentUserValue).toEqual(user);
    });

    it('ignores an answer that arrives after a sign-in', () => {
      service.validateSession().subscribe();
      service.googleAuthenticate('token').subscribe();
      httpMock.expectOne(signIn).flush({ message: '', data: user });
      httpMock.expectOne(validate).flush({ message: '', data: other });

      expect(service.currentUserValue).toEqual(user);
    });

    // Pages wait for the end of a check before they show anything of the user's
    it('still ends a check whose late answer it ignores', () => {
      let ended = false;
      service
        .validateSession()
        .pipe(finalize(() => (ended = true)))
        .subscribe();
      service.googleAuthenticate('token').subscribe();
      httpMock.expectOne(signIn).flush({ message: '', data: user });
      expect(ended).toBeFalse();
      httpMock.expectOne(validate).flush({ message: '', data: other });

      expect(ended).toBeTrue();
      expect(service.currentUserValue).toEqual(user);
    });

    it('still ends a check that fails after a sign-in', () => {
      let ended = false;
      service
        .validateSession()
        .pipe(finalize(() => (ended = true)))
        .subscribe({ error: () => undefined });
      service.googleAuthenticate('token').subscribe();
      httpMock.expectOne(signIn).flush({ message: '', data: user });
      httpMock
        .expectOne(validate)
        .flush(null, { status: 401, statusText: 'Unauthorized' });

      expect(ended).toBeTrue();
      expect(service.currentUserValue).toEqual(user);
    });

    it('ignores an answer that arrives after a logout', () => {
      service.validateSession().subscribe();
      service.logout().subscribe();
      httpMock.expectOne(`${v2}/users/logout`).flush({ message: '' });
      httpMock.expectOne(validate).flush({ message: '', data: user });

      expect(service.currentUserValue).toBeNull();
    });

    it('ignores an answer that arrives after the account is deleted', () => {
      service.validateSession().subscribe();
      service.deleteAccount(user._id).subscribe();
      httpMock
        .expectOne(`${v2}/users/delete/${user._id}`)
        .flush({ message: '' });
      httpMock.expectOne(validate).flush({ message: '', data: user });

      expect(service.currentUserValue).toBeNull();
    });

    it('does not give a new username to another account', () => {
      service.updateUsername(user._id, 'renamed').subscribe();
      service.googleAuthenticate('token').subscribe();
      httpMock.expectOne(signIn).flush({ message: '', data: other });
      httpMock
        .expectOne(`${v2}/users/update/${user._id}`)
        .flush({ message: '', username: 'renamed' });

      expect(service.currentUserValue).toEqual(other);
    });
  });

  it('clears current user on logout', () => {
    service.validateSession().subscribe();
    httpMock
      .expectOne(`${v2}/users/validate`)
      .flush({ message: 'Authenticated', data: user });
    expect(service.currentUserValue).toEqual(user);

    service.logout().subscribe();
    httpMock.expectOne(`${v2}/users/logout`).flush({ message: 'Logged out' });

    expect(service.currentUserValue).toBeNull();
  });

  it('deletes the account and clears the current user', () => {
    service.validateSession().subscribe();
    httpMock
      .expectOne(`${v2}/users/validate`)
      .flush({ message: 'Authenticated', data: user });
    expect(service.currentUserValue).toEqual(user);

    service.deleteAccount(user._id).subscribe();
    const req = httpMock.expectOne(`${v2}/users/delete/${user._id}`);
    expect(req.request.method).toBe('DELETE');
    req.flush({ message: 'User successfully deleted' });

    expect(service.currentUserValue).toBeNull();
  });

  it('clearSession drops the user without a backend call', () => {
    service.validateSession().subscribe();
    httpMock
      .expectOne(`${v2}/users/validate`)
      .flush({ message: 'Authenticated', data: user });

    service.clearSession();

    expect(service.currentUserValue).toBeNull();
    expect(service.currentAuthStateValue).toBe('logged out');
    httpMock.expectNone(`${v2}/users/logout`);
  });

  it('says when the first session check has ended, after setting the user', () => {
    const seen: [boolean, string | undefined][] = [];
    service.sessionAnswered$.subscribe((answered) =>
      seen.push([answered, service.getId()])
    );
    validateAs('u1');
    expect(seen).toEqual([
      [false, undefined],
      [true, 'u1'],
    ]);
  });

  it('counts a failed session check as an answer', () => {
    let answered = false;
    service.sessionAnswered$.subscribe((value) => (answered = value));
    service.validateSession().subscribe({ error: () => undefined });
    expect(answered).toBeFalse();
    httpMock
      .expectOne(`${v2}/users/validate`)
      .error(new ProgressEvent('error'));
    expect(answered).toBeTrue();
  });

  it('does not restore the previous user when a late reaction rolls back', () => {
    const signIn = (data: IUser) => {
      service.validateSession().subscribe();
      httpMock
        .expectOne(`${v2}/users/validate`)
        .flush({ message: 'Authenticated', data });
    };
    const nextUser = { ...user, _id: 'u2' };

    signIn(user);
    const rollback = service.toggleReaction('r1', 'like');
    service.clearSession();
    signIn(nextUser);
    rollback?.();

    expect(service.currentUserValue).toEqual(nextUser);
  });

  it('takes back only the reactions that failed', () => {
    service.validateSession().subscribe();
    httpMock.expectOne(`${v2}/users/validate`).flush({
      message: 'Authenticated',
      data: { ...user, likedReviews: ['liked'], dislikedReviews: ['disliked'] },
    });

    const rollbacks = ['liked', 'disliked', 'new'].map((id) =>
      service.toggleReaction(id, 'like')
    );
    service.toggleReaction('saved', 'like');
    rollbacks.forEach((rollback) => rollback?.());

    expect(service.currentUserValue?.likedReviews).toEqual(['saved', 'liked']);
    expect(service.currentUserValue?.dislikedReviews).toEqual(['disliked']);
  });
});
