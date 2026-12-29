import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { IUser } from './user.schema';
import { environment } from 'environments/environment';
import { UserService } from './user.service';

const user = { _id: 'u1', email: 'a@student.monash.edu' } as IUser;

describe('UserService session state', () => {
  let service: UserService;
  let httpMock: HttpTestingController;
  const v2 = environment.apiV2Url;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(UserService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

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
