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

  it('leaves current user null when validation fails', () => {
    service.validateSession().subscribe({ error: () => undefined });
    httpMock
      .expectOne(`${v2}/users/validate`)
      .flush(null, { status: 401, statusText: 'Unauthorized' });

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
