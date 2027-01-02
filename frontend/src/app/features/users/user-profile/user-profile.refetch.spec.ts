import { signal } from '@angular/core';
import {
  ComponentFixture,
  fakeAsync,
  TestBed,
  tick,
} from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { ReviewService } from '@features/reviews/review.service';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { IUser } from '../user.schema';
import { AutoSaveService } from '@features/auto-save/auto-save.service';
import { SaveStatus } from '@features/auto-save/auto-save.types';
import { UserService } from '../user.service';
import { UserProfileComponent } from './user-profile.component';
import { State } from './user-profile.state';

describe('UserProfileComponent review loading', () => {
  const user = {
    _id: 'u1',
    username: 'anika',
    email: 'anika@student.monash.edu',
    likedReviews: [] as string[],
  } as IUser;
  const params = (username: string) => convertToParamMap({ username });

  let currentUser$: BehaviorSubject<IUser | null>;
  let paramMap: BehaviorSubject<ReturnType<typeof params>>;
  let getReviewsByUser: jasmine.Spy;
  let openMarks: jasmine.Spy;
  let fixture: ComponentFixture<UserProfileComponent>;
  let state: State | undefined;
  const marks = signal<SaveStatus>('account');

  function load() {
    state = undefined;
    fixture = TestBed.createComponent(UserProfileComponent);
    fixture.componentInstance.state$.subscribe((s) => (state = s));
    fixture.detectChanges();
  }

  beforeEach(() => {
    currentUser$ = new BehaviorSubject<IUser | null>(user);
    paramMap = new BehaviorSubject(params('anika'));
    getReviewsByUser = jasmine
      .createSpy('getReviewsByUser')
      .and.callFake(() => of([]));
    openMarks = jasmine.createSpy('open').and.returnValue({ status: marks });
    marks.set('account');
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { paramMap } },
        { provide: Router, useValue: {} },
        {
          provide: UserService,
          useValue: {
            currentUser$,
            sessionAnswered$: of(true),
            getByUsername: () => of(user),
          },
        },
        { provide: ReviewService, useValue: { getReviewsByUser } },
        { provide: AutoSaveService, useValue: { open: openMarks } },
      ],
    }).overrideComponent(UserProfileComponent, {
      set: { template: '', imports: [] },
    });
  });

  it('keeps the loaded reviews when the user likes one', () => {
    load();
    currentUser$.next({ ...user, likedReviews: ['r1'] });

    expect(getReviewsByUser).toHaveBeenCalledTimes(1);
  });

  it('follows a changed username', () => {
    load();
    currentUser$.next({ ...user, username: 'anika2' });
    paramMap.next(params('anika2'));
    fixture.detectChanges();

    expect(state?.username).toBe('anika2');
    expect(state?.isCurrentUser).toBeTrue();
  });

  it('stops being the current user after signing out', () => {
    load();
    currentUser$.next(null);

    expect(state?.isCurrentUser).toBeFalse();
  });

  it('lets students rate units on their own profile, but not staff', () => {
    load();
    expect(state?.canRate).toBeTrue();

    currentUser$.next({ ...user, _id: 'u3', email: 'anika@monash.edu' });
    fixture.detectChanges();
    expect(state?.isCurrentUser).toBeTrue();
    expect(state?.canRate).toBeFalse();
  });

  it('shows the reviews and the finished units at once, when the marks are in', () => {
    marks.set('checking');
    load();
    expect(state).toBeUndefined();

    marks.set('account');
    fixture.detectChanges();
    expect(state?.showFinishedUnits).toBeTrue();
  });

  it('does not keep the reviews waiting for marks that never come', fakeAsync(() => {
    marks.set('checking');
    load();
    tick(3000);
    expect(state?.showFinishedUnits).toBeFalse();

    marks.set('account');
    fixture.detectChanges();
    expect(state?.showFinishedUnits).toBeFalse();
  }));

  it('leaves the finished units out when the marks or the reviews fail', () => {
    marks.set('unreached');
    load();
    expect(state?.username).toBe('anika');
    expect(state?.showFinishedUnits).toBeFalse();

    marks.set('account');
    getReviewsByUser.and.returnValue(throwError(() => new Error('500')));
    load();
    expect(state?.username).toBe('anika');
    expect(state?.canRate).toBeFalsy();
  });

  it('does not load marks for the profile of someone else', () => {
    currentUser$.next({ ...user, _id: 'u2', username: 'ben' });
    load();
    expect(state?.username).toBe('anika');
    expect(state?.showFinishedUnits).toBeFalse();
    expect(state?.canRate).toBeFalse();
    expect(openMarks).not.toHaveBeenCalled();
  });
});
