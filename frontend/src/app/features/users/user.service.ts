import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { dropDraftsOf } from '@features/reviews/review-form/review-draft.helper';
import { MAX_SESSION_WAIT } from './session-lock.interceptor';
import { StudentKeyService } from './student-key.service';
import { AuthState, IUser } from './user.schema';
import { environment } from 'environments/environment';
import {
  BehaviorSubject,
  catchError,
  combineLatest,
  defer,
  distinctUntilChanged,
  EMPTY,
  filter,
  finalize,
  fromEvent,
  map,
  merge,
  Observable,
  of,
  shareReplay,
  skip,
  switchMap,
  tap,
  timeout,
  timer,
} from 'rxjs';

interface UserResponse {
  message: string;
  data: IUser;
}

export const ACCOUNT_KEY = 'signedInAccount';

const MAX_ANSWER_WAIT = 2 * MAX_SESSION_WAIT;
const ASK_AGAIN_AFTER = 30_000;

@Injectable({
  providedIn: 'root',
})
export class UserService {
  private url = environment.apiV2Url + '/users';
  private http = inject(HttpClient);
  private studentKey = inject(StudentKeyService);

  private _currentUser = new BehaviorSubject<IUser | null>(null);
  public currentUser$: Observable<IUser | null> =
    this._currentUser.asObservable();
  get currentUserValue(): IUser | null {
    return this._currentUser.getValue();
  }

  private _authState = new BehaviorSubject<AuthState>('logged out');
  authState$: Observable<AuthState> = this._authState.asObservable();
  get currentAuthStateValue(): AuthState {
    return this._authState.getValue();
  }

  private _sessionAnswered = new BehaviorSubject<boolean | undefined>(
    undefined
  );
  sessionAnswered$ = this._sessionAnswered.asObservable();

  private accountInDoubt = new BehaviorSubject(false);
  confirmedAccount$ = combineLatest([
    this._currentUser,
    this._sessionAnswered,
    this.accountInDoubt,
  ]).pipe(
    filter(([, answered]) => !!answered),
    map(([user, , inDoubt]) => (inDoubt ? null : (user?._id ?? null))),
    distinctUntilChanged()
  );

  private sessionCheck$?: Observable<unknown>;
  private sessionNumber = 0;
  private refreshingSession: number | null = null;

  constructor() {
    this._currentUser
      .pipe(
        map((user) => user?._id ?? ''),
        distinctUntilChanged(),
        skip(1),
        filter(() => !this.accountInDoubt.value)
      )
      .subscribe((id) => this.noteAccount(id));

    merge(
      fromEvent<StorageEvent>(window, 'storage').pipe(
        filter(({ key, newValue }) => key === ACCOUNT_KEY && newValue !== null),
        tap(({ newValue }) => {
          const isShown = newValue === (this.getId() ?? '');
          if (isShown && this._sessionAnswered.value) return;
          this.sessionNumber++;
          this.accountInDoubt.next(true);
        })
      ),
      fromEvent(document, 'visibilitychange'),
      fromEvent(window, 'pageshow')
    )
      .pipe(
        switchMap(() => {
          if (this._sessionAnswered.value === false) this.checkSession();
          return (this.sessionCheck$ ?? EMPTY).pipe(
            timeout({ first: MAX_ANSWER_WAIT, with: () => of(null) }),
            filter(() => this.accountInDoubt.value || this.accountChanged()),
            switchMap(() => this.followAccount())
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe();
  }

  private noteAccount(id: string): void {
    try {
      localStorage.setItem(ACCOUNT_KEY, id);
    } catch {
      try {
        localStorage.removeItem(ACCOUNT_KEY);
      } catch {
        return;
      }
    }
  }

  private accountChanged(): boolean {
    const shown = this.getId() ?? '';
    return !!this._sessionAnswered.value && this.latestAccount() !== shown;
  }

  private followAccount(): Observable<unknown> {
    const session = ++this.sessionNumber;
    this.accountInDoubt.next(true);
    return this.validateSession().pipe(
      timeout(MAX_ANSWER_WAIT),
      catchError(({ status }: HttpErrorResponse) => {
        if (session === this.sessionNumber) {
          if ([401, 403, 404].includes(status)) this.changeSession(null);
          else if (this.getId()) this._currentUser.next(null);
        }
        return timer(ASK_AGAIN_AFTER).pipe(
          filter(() => this.accountInDoubt.value),
          switchMap(() => this.followAccount())
        );
      })
    );
  }

  /* -------------------------- Auth state management ------------------------- */

  setState(state: AuthState): void {
    this._authState.next(state);
  }

  /**
   * Clears the current session state locally without calling the backend.
   *
   * Used by the auth interceptor when a token refresh fails: the cookies are
   * already invalid, so there is no authenticated /logout call to make — we
   * just drop the in-memory user so every caller observes a logged-out state.
   * Does nothing if someone signed in or out after that refresh was sent.
   */
  clearSession(): void {
    const session = this.refreshingSession ?? this.sessionNumber;
    if (session !== this.sessionNumber || this.accountInDoubt.value) return;
    this.changeSession(null);
    this._authState.next('logged out');
  }

  private changeSession(user: IUser | null): void {
    this.sessionNumber++;
    this.accountInDoubt.next(true);
    if (user?._id !== this.getId()) this._currentUser.next(user);
    this._sessionAnswered.next(true);
    this.accountInDoubt.next(false);
    if (user || this.latestAccount()) this.noteAccount(user?._id ?? '');
  }

  accountDeleted(): void {
    this.changeSession(null);
  }

  /* --------------------- Business logic state management -------------------- */

  getId() {
    const currentUser = this._currentUser.value;
    if (!currentUser) return;
    return currentUser._id;
  }

  get lastAccount(): string | null {
    try {
      return localStorage.getItem(ACCOUNT_KEY);
    } catch {
      return null;
    }
  }

  latestAccount(): string {
    return this.lastAccount ?? this.getId() ?? '';
  }

  addReview(reviewId: string) {
    const currentUser = this._currentUser.value;
    if (!currentUser) return;

    const updatedReviews = currentUser.reviews.concat(reviewId);
    this._currentUser.next({
      ...currentUser,
      reviews: updatedReviews,
    });
  }

  removeReview(reviewId: string) {
    const currentUser = this._currentUser.value;
    if (!currentUser) return;

    const updatedReviews = currentUser.reviews.filter(
      (revId) => revId !== reviewId
    );
    this._currentUser.next({
      ...currentUser,
      reviews: updatedReviews,
    });
  }

  setQuickRating(unitCode: string, stars: number) {
    const currentUser = this._currentUser.value;
    if (!currentUser) return;

    this._currentUser.next({
      ...currentUser,
      quickRatings: { ...currentUser.quickRatings, [unitCode]: stars },
    });
  }

  toggleReaction(reviewId: string, reactionType: 'like' | 'dislike') {
    const user = this._currentUser.getValue();
    if (!user) return;

    const likedSet = new Set(user.likedReviews);
    const dislikedSet = new Set(user.dislikedReviews);

    // Toggling this puts the review back without undoing later changes
    let undo = reactionType;
    if (likedSet.has(reviewId)) undo = 'like';
    if (dislikedSet.has(reviewId)) undo = 'dislike';

    if (reactionType === 'like') {
      if (likedSet.has(reviewId)) {
        likedSet.delete(reviewId); // un-like
      } else {
        likedSet.add(reviewId); // like
        dislikedSet.delete(reviewId); // remove dislike (if it exists)
      }
    } else {
      if (dislikedSet.has(reviewId)) {
        dislikedSet.delete(reviewId); // un-dislike
      } else {
        dislikedSet.add(reviewId); // dislike
        likedSet.delete(reviewId); // remove like (if it exists)
      }
    }

    this._currentUser.next({
      ...user,
      likedReviews: Array.from(likedSet),
      dislikedReviews: Array.from(dislikedSet),
    });

    return () => {
      console.warn('API failed: rolling back reaction update');
      // Signed out or switched account in the meantime: don't undo that
      if (this._currentUser.value?._id !== user._id) return;
      this.toggleReaction(reviewId, undo);
    };
  }

  /* -------------------------------- API calls ------------------------------- */

  me(): Observable<IUser> {
    return this.http
      .get<IUser>(`${this.url}/me`, { withCredentials: true })
      .pipe(tap((user) => this._currentUser.next(user)));
  }

  getByUsername(username: string): Observable<IUser> {
    return this.http.get<IUser>(`${this.url}/${username}`);
  }

  updateUsername(userId: string, username: string): Observable<string> {
    return this.http
      .put<{
        message: string;
        username: string;
      }>(
        `${this.url}/update/${userId}`,
        { username },
        { withCredentials: true }
      )
      .pipe(
        map((res) => res.username),
        tap((newUsername) => {
          const user = this._currentUser.value;
          if (user && user._id === userId)
            this._currentUser.next({ ...user, username: newUsername });
        })
      );
  }

  googleAuthenticate(idToken: string): Observable<IUser> {
    return (this.sessionCheck$ ?? of(null)).pipe(
      timeout({ first: MAX_SESSION_WAIT, with: () => of(null) }),
      switchMap(() =>
        this.http.post<UserResponse>(
          `${this.url}/google/authenticate`,
          { idToken, secret: this.studentKey.secret },
          { withCredentials: true }
        )
      ),
      map((response) => response.data),
      switchMap(async (user) => {
        await this.studentKey.signedIn({ userId: user._id, idToken });
        return user;
      }),
      tap((user) => this.changeSession(user))
    );
  }

  refreshToken() {
    return defer(() => {
      this.refreshingSession = this.sessionNumber;
      return this.http.post(
        `${this.url}/refresh`,
        {},
        { withCredentials: true }
      );
    }).pipe(finalize(() => (this.refreshingSession = null)));
  }

  /** Emits null for a visitor who is signed out. */
  validateSession(): Observable<IUser | null> {
    const session = this.sessionNumber;
    return this.http
      .get<{
        message: string;
        data: IUser | null;
      }>(`${this.url}/validate`, { withCredentials: true })
      .pipe(
        map((response) => response.data),
        tap({
          next: (user) => {
            if (session !== this.sessionNumber) return;
            if (!user || this.accountInDoubt.value) this.changeSession(user);
            else if (user._id !== this.getId()) this._currentUser.next(user);
            this._sessionAnswered.next(true);
          },
          error: ({ status }: HttpErrorResponse) => {
            if (session === this.sessionNumber && !this._sessionAnswered.value)
              this._sessionAnswered.next([401, 403].includes(status));
          },
        })
      );
  }

  checkSession(): void {
    this.sessionCheck$ = this.validateSession().pipe(
      catchError(() => of(null)),
      shareReplay(1)
    );
    this.sessionCheck$.subscribe();
  }

  deleteAccount(userId: string): Observable<{ message: string }> {
    return this.http
      .delete<{
        message: string;
      }>(`${this.url}/delete/${userId}`, { withCredentials: true })
      .pipe(
        tap(() => {
          dropDraftsOf(userId);
          this.changeSession(null);
        })
      );
  }

  logout(everywhere = false): Observable<{ message: string }> {
    const userId = this.getId();
    return this.http
      .post<{
        message: string;
      }>(`${this.url}/logout`, { everywhere }, { withCredentials: true })
      .pipe(
        tap({
          next: () => this.changeSession(null),
          finalize: () => {
            if (userId && !this.getId()) dropDraftsOf(userId);
          },
        })
      );
  }
}
