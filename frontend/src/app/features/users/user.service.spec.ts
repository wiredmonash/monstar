import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { StudentKeyService } from './student-key.service';
import { IUser } from './user.schema';
import { environment } from 'environments/environment';
import { ACCOUNT_KEY, UserService } from './user.service';

const user = { _id: 'u1', email: 'a@student.monash.edu' } as IUser;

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

    localStorage.setItem(ACCOUNT_KEY, 'u2');
    validateAs('u1');
    expect(account()).toBe('u2');

    service.logout().subscribe();
    httpMock.expectOne(`${v2}/users/logout`).flush({ message: '' });
    expect(account()).toBe('');
  });

  it('keeps a session it lost to itself: another tab may still have it', () => {
    validateAs('u1');
    service.clearSession();
    expect(localStorage.getItem(ACCOUNT_KEY)).toBe('u1');
    validateAs('u2');
    expect(localStorage.getItem(ACCOUNT_KEY)).toBe('u2');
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

  it('gets the key to the marks before it says who signed in', async () => {
    const studentKey = TestBed.inject(StudentKeyService);
    const signedIn = spyOn(studentKey, 'signedIn').and.callFake(async () =>
      expect(service.currentUserValue).toBeNull()
    );

    const done = firstValueFrom(service.googleAuthenticate('token'));
    const signIn = httpMock.expectOne(`${v2}/users/google/authenticate`);
    expect(signIn.request.body).toEqual({
      idToken: 'token',
      secret: studentKey.secret,
    });
    signIn.flush({ message: 'Login successful', data: user });
    await done;

    expect(signedIn).toHaveBeenCalledOnceWith({
      userId: 'u1',
      idToken: 'token',
    });
    expect(service.currentUserValue).toEqual(user);
  });

  describe('when someone signs in or out while a check is running', () => {
    const validate = `${v2}/users/validate`;
    const signIn = `${v2}/users/google/authenticate`;
    const other = { ...user, _id: 'u2' };

    beforeEach(() =>
      spyOn(TestBed.inject(StudentKeyService), 'signedIn').and.resolveTo()
    );

    it('signs in only after the startup check found another account', async () => {
      service.checkSession();
      const signedIn = firstValueFrom(service.googleAuthenticate('token'));
      httpMock.expectNone(signIn);

      httpMock.expectOne(validate).flush({ message: '', data: other });
      httpMock.expectOne(signIn).flush({ message: '', data: user });
      await signedIn;

      expect(service.currentUserValue).toEqual(user);
    });

    it('signs in only after the startup check failed', async () => {
      service.checkSession();
      const signedIn = firstValueFrom(service.googleAuthenticate('token'));
      httpMock.expectNone(signIn);

      httpMock
        .expectOne(validate)
        .flush(null, { status: 401, statusText: 'Unauthorized' });
      httpMock.expectOne(signIn).flush({ message: '', data: user });
      await signedIn;

      expect(service.currentUserValue).toEqual(user);
    });

    it('ignores an answer that arrives after a logout', () => {
      validateAs(user._id);
      service.validateSession().subscribe();
      service.logout().subscribe();
      httpMock.expectOne(`${v2}/users/logout`).flush({ message: '' });
      httpMock.expectOne(validate).flush({ message: '', data: user });

      expect(service.currentUserValue).toBeNull();
    });

    it('ignores an answer that arrives after the account is deleted', () => {
      validateAs(user._id);
      service.validateSession().subscribe();
      service.deleteAccount(user._id).subscribe();
      httpMock
        .expectOne(`${v2}/users/delete/${user._id}`)
        .flush({ message: '' });
      httpMock.expectOne(validate).flush({ message: '', data: user });

      expect(service.currentUserValue).toBeNull();
    });

    it('does not give a new username to another account', async () => {
      service.updateUsername(user._id, 'renamed').subscribe();
      const signedIn = firstValueFrom(service.googleAuthenticate('token'));
      httpMock.expectOne(signIn).flush({ message: '', data: other });
      await signedIn;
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

  it('deletes the review drafts on logout, unless the user stays signed in', () => {
    const key = `reviewDraft:${user._id}:fit1045`;
    const draft = () => localStorage.getItem(key);
    const logout = (status: number, sessionEnded = false) => {
      service.validateSession().subscribe();
      httpMock
        .expectOne(`${v2}/users/validate`)
        .flush({ message: 'Authenticated', data: user });
      localStorage.setItem(key, '{"title":"Half a review"}');

      service.logout().subscribe({ error: () => undefined });
      const request = httpMock.expectOne(`${v2}/users/logout`);
      if (sessionEnded) service.clearSession();
      expect(draft()).not.toBeNull();
      request.flush(null, { status, statusText: 'Answer' });
      return draft();
    };

    expect(logout(500)).not.toBeNull();
    expect(logout(401, true)).toBeNull();
    expect(logout(200)).toBeNull();
  });

  it('deletes the account and clears the current user', () => {
    service.validateSession().subscribe();
    httpMock
      .expectOne(`${v2}/users/validate`)
      .flush({ message: 'Authenticated', data: user });
    expect(service.currentUserValue).toEqual(user);

    const draft = `reviewDraft:${user._id}:fit1045`;
    localStorage.setItem(draft, '{"title":"Half a review"}');

    service.deleteAccount(user._id).subscribe();
    const req = httpMock.expectOne(`${v2}/users/delete/${user._id}`);
    expect(req.request.method).toBe('DELETE');
    req.flush({ message: 'User successfully deleted' });

    expect(localStorage.getItem(draft)).toBeNull();
    expect(service.currentUserValue).toBeNull();
  });

  it('sends credentials on authed reads and updates', () => {
    service.me().subscribe();
    const meReq = httpMock.expectOne(`${v2}/users/me`);
    expect(meReq.request.withCredentials).toBeTrue();
    meReq.flush(user);

    service.updateUsername('u1', 'newname').subscribe();
    const updateReq = httpMock.expectOne(`${v2}/users/update/u1`);
    expect(updateReq.request.withCredentials).toBeTrue();
    updateReq.flush({ message: 'ok', username: 'newname' });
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
    const seen: [boolean | undefined, string | undefined][] = [];
    service.sessionAnswered$.subscribe((answered) =>
      seen.push([answered, service.getId()])
    );
    validateAs('u1');
    expect(seen).toEqual([
      [undefined, undefined],
      [true, 'u1'],
    ]);
  });

  it('tells a server that fails from one that says nobody is signed in', () => {
    let answered: boolean | undefined;
    service.sessionAnswered$.subscribe((value) => (answered = value));
    const checked = (status: number) => {
      service.validateSession().subscribe({ error: () => undefined });
      httpMock
        .expectOne(`${v2}/users/validate`)
        .error(new ProgressEvent('error'), { status });
      return answered;
    };
    expect(answered).toBeUndefined();
    expect(checked(0)).toBeFalse();
    expect(checked(500)).toBeFalse();
    expect(checked(403)).toBeTrue();
  });

  it('ignores a session check that ends after somebody signed in', async () => {
    let answered: boolean | undefined;
    service.sessionAnswered$.subscribe((value) => (answered = value));
    spyOn(TestBed.inject(StudentKeyService), 'signedIn').and.resolveTo();
    const checks = [1, 2].map(() => {
      service.validateSession().subscribe({ error: () => undefined });
      return httpMock.match(`${v2}/users/validate`)[0];
    });
    const done = firstValueFrom(service.googleAuthenticate('token'));
    httpMock
      .expectOne(`${v2}/users/google/authenticate`)
      .flush({ message: 'Login successful', data: user });
    await done;
    expect(answered).toBeTrue();
    checks[0].flush({ message: 'Not authenticated', data: null });
    checks[1].error(new ProgressEvent('error'), { status: 500 });
    expect(service.currentUserValue).toEqual(user);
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
