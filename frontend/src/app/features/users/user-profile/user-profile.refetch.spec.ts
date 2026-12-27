import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { ReviewService } from '@features/reviews/review.service';
import { BehaviorSubject, of } from 'rxjs';
import { IUser } from '../user.schema';
import { AutoSaveService } from '@features/auto-save/auto-save.service';
import { UserService } from '../user.service';
import { UserProfileComponent } from './user-profile.component';
import { State } from './user-profile.state';

describe('UserProfileComponent review loading', () => {
  const user = {
    _id: 'u1',
    username: 'anika',
    likedReviews: [] as string[],
  } as IUser;
  const params = (username: string) => convertToParamMap({ username });

  let currentUser$: BehaviorSubject<IUser | null>;
  let paramMap: BehaviorSubject<ReturnType<typeof params>>;
  let getReviewsByUser: jasmine.Spy;
  let state: State;

  beforeEach(() => {
    currentUser$ = new BehaviorSubject<IUser | null>(user);
    paramMap = new BehaviorSubject(params('anika'));
    getReviewsByUser = jasmine
      .createSpy('getReviewsByUser')
      .and.callFake(() => of([]));
    TestBed.configureTestingModule({
      imports: [UserProfileComponent, NoopAnimationsModule],
      providers: [
        { provide: ActivatedRoute, useValue: { paramMap } },
        { provide: Router, useValue: {} },
        {
          provide: UserService,
          useValue: {
            currentUser$,
            sessionChecked: signal(true),
            getByUsername: () => of(user),
          },
        },
        { provide: ReviewService, useValue: { getReviewsByUser } },
        { provide: AutoSaveService, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(UserProfileComponent);
    fixture.componentInstance.state$.subscribe((s) => (state = s));
    fixture.detectChanges(); // sends sessionChecked
  });

  it('keeps the loaded reviews when the user likes one', () => {
    currentUser$.next({ ...user, likedReviews: ['r1'] });

    expect(getReviewsByUser).toHaveBeenCalledTimes(1);
  });

  it('follows a changed username', () => {
    currentUser$.next({ ...user, username: 'anika2' });
    paramMap.next(params('anika2'));

    expect(state.username).toBe('anika2');
    expect(state.isCurrentUser).toBeTrue();
  });

  it('stops being the current user after signing out', () => {
    currentUser$.next(null);

    expect(state.isCurrentUser).toBeFalse();
  });
});
