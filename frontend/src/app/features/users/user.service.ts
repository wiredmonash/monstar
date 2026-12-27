import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MAX_SESSION_WAIT } from './session-lock.interceptor';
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

interface SessionResponse {
  message: string;
  data: IUser | null;
}

/**
 * Local storage key for the id of the account signed in on this browser, empty
 * once signed out. Other tabs only learn of either through it: each has its own
 * UserService, and keeps its user until a request fails.
 */
export const ACCOUNT_KEY = 'signedInAccount';

/** Leaves room for a token refresh that itself waits for another tab. */
const MAX_ANSWER_WAIT = 2 * MAX_SESSION_WAIT;

/** How long a tab waits to ask again whose cookies it has. */
const ASK_AGAIN_AFTER = 30_000;

@Injectable({
  providedIn: 'root',
})
export class UserService {
  private url = environment.apiV2Url + '/users';
  private http = inject(HttpClient);

  private _currentUser = new BehaviorSubject<IUser | null>(null);
  public currentUser$: Observable<IUser | null> =
    this._currentUser.asObservable();
  get currentUserValue(): IUser | null {
    return this._currentUser.getValue();
  }

  private _sessionAnswered = new BehaviorSubject(false);
  /** False until the first session check ends: no user can mean not known yet. */
  sessionAnswered$: Observable<boolean> = this._sessionAnswered.asObservable();
  readonly sessionChecked = toSignal(this._sessionAnswered, {
    requireSync: true,
  });
  private sessionCheck$: Observable<unknown> | null = null;

  // Goes up on every sign-in and sign-out, so that late answers can be ignored
  private sessionNumber = 0;
  // The session that the token refresh in flight was sent for, if any
  private refreshingSession: number | null = null;

  private _authState = new BehaviorSubject<AuthState>('logged out');
  authState$: Observable<AuthState> = this._authState.asObservable();
  get currentAuthStateValue(): AuthState {
    return this._authState.getValue();
  }

  // Another tab changed the account, and the server has not yet said whose
  // cookies there are now. Until then this tab must not tell the others.
  // Set the user before this goes false, or the old account counts as confirmed.
  private accountInDoubt = new BehaviorSubject(false);
  /** Whose private data this tab may show: nobody's while that is in doubt. */
  confirmedAccount$: Observable<string | null> = combineLatest([
    this._currentUser,
    this._sessionAnswered,
    this.accountInDoubt,
  ]).pipe(
    filter(([, answered]) => answered),
    map(([user, , inDoubt]) => (inDoubt ? null : (user?._id ?? null))),
    distinctUntilChanged()
  );

  constructor() {
    this._currentUser
      .pipe(
        map((user) => user?._id ?? ''),
        distinctUntilChanged(),
        // Nobody has signed in or out yet
        skip(1)
      )
      .subscribe((id) => {
        if (!this.accountInDoubt.value) this.noteAccount(id);
      });

    merge(
      fromEvent<StorageEvent>(window, 'storage').pipe(
        filter(({ key }) => key === ACCOUNT_KEY),
        // The note itself may already hold this tab's older answer again
        tap(({ newValue }) => {
          const news = newValue !== (this.getId() ?? '');
          if (newValue !== null && (news || !this.sessionChecked()))
            this.accountInDoubt.next(true);
        })
      ),
      // A sleeping page misses storage events
      fromEvent(document, 'visibilitychange'),
      fromEvent(window, 'pageshow')
    )
      .pipe(
        // Each event replaces a question about an account that is now an old one
        switchMap(() =>
          (this.sessionCheck$ ?? EMPTY).pipe(
            timeout({ first: MAX_ANSWER_WAIT, with: () => of(null) }),
            filter(() => this.accountInDoubt.value || this.accountChanged()),
            switchMap(() => this.followAccount())
          )
        ),
        takeUntilDestroyed()
      )
      .subscribe();
  }

  /* ------------------------------- Other tabs ------------------------------- */

  private noteAccount(id: string): void {
    try {
      localStorage.setItem(ACCOUNT_KEY, id);
    } catch {
      // Storage is blocked or full: no answer is better than an old one
      try {
        localStorage.removeItem(ACCOUNT_KEY);
      } catch {
        // Blocked, so there is no old answer either
      }
    }
  }

  /** The account the last tab to sign in or out left, empty if signed out. */
  latestAccount(): string {
    const ours = this.getId() ?? '';
    try {
      return localStorage.getItem(ACCOUNT_KEY) ?? ours;
    } catch {
      return ours;
    }
  }

  private accountChanged(): boolean {
    return this.latestAccount() !== (this.getId() ?? '');
  }

  /**
   * Shows the account that the cookies belong to, which another tab changed.
   * The server decides, not the note: a tab can leave an old one. The page does
   * not reload, so that an unsaved review stays.
   */
  private followAccount(): Observable<unknown> {
    const session = ++this.sessionNumber; // Ignore answers about the old account
    this.accountInDoubt.next(true);
    return this.http
      .get<SessionResponse>(`${this.url}/validate`, { withCredentials: true })
      .pipe(
        timeout(MAX_ANSWER_WAIT),
        map((response) => response.data),
        tap((user) => {
          if (session !== this.sessionNumber) return;
          // No user: the browser has no session cookies any more
          if (user?._id !== this.getId()) this._currentUser.next(user);
          this.accountInDoubt.next(false);
          this.noteAccount(user?._id ?? '');
        }),
        catchError((error: HttpErrorResponse) => {
          const signedOut = [401, 403, 404].includes(error.status);
          if (session === this.sessionNumber) {
            // Nobody is safer than the old account, whose cookies are gone
            if (this.getId()) this._currentUser.next(null);
            this.accountInDoubt.next(!signedOut);
          }
          if (signedOut) this.noteAccount(this.getId() ?? '');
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
    if (session !== this.sessionNumber) return;
    this.endSession();
    this._authState.next('logged out');
  }

  /** Drops the user after the server said that the session is over. */
  private endSession(): void {
    if (!this.accountInDoubt.value) this.changeSession(null);
    // The question about the new account is still open, and tells the other tabs
    else if (this.getId()) this._currentUser.next(null);
  }

  /** Sets the user after a sign-in or sign-out. */
  private changeSession(user: IUser | null): void {
    this.sessionNumber++;
    // Open pages load again on every value, so don't repeat that nobody is here
    if (user || this.getId()) this._currentUser.next(user);
    this.accountInDoubt.next(false);
    // Also when this tab showed the same before, but another tab did not
    if (user || this.latestAccount()) this.noteAccount(user?._id ?? '');
    this._sessionAnswered.next(true);
  }

  /** Sets the user from a read, unless someone signed in or out meanwhile. */
  private readSession<T extends IUser | null>(
    request: Observable<T>
  ): Observable<T> {
    return defer(() => {
      const session = this.sessionNumber;
      return request.pipe(
        tap((user) => {
          if (session !== this.sessionNumber) return;
          if (user) this._currentUser.next(user);
          else this.endSession();
        })
      );
    });
  }

  /* --------------------- Business logic state management -------------------- */

  getId() {
    const currentUser = this._currentUser.value;
    if (!currentUser) return;
    return currentUser._id;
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
    return this.readSession(this.http.get<IUser>(`${this.url}/me`));
  }

  getByUsername(username: string): Observable<IUser> {
    return this.http.get<IUser>(`${this.url}/${username}`);
  }

  updateUsername(userId: string, username: string): Observable<string> {
    return this.http
      .put<{
        message: string;
        username: string;
      }>(`${this.url}/update/${userId}`, { username })
      .pipe(
        map((res) => res.username),
        tap((newUsername) => {
          const user = this._currentUser.value;
          if (user && user._id === userId)
            this._currentUser.next({ ...user, username: newUsername });
        })
      );
  }

  /**
   * Waits for the startup check first. If the check refreshed the tokens after
   * the sign-in, its cookies would replace the new user's. A check that hangs
   * does not block the sign-in forever.
   */
  googleAuthenticate(idToken: string): Observable<IUser> {
    return (this.sessionCheck$ ?? of(null)).pipe(
      timeout({ first: MAX_SESSION_WAIT, with: () => of(null) }),
      switchMap(() =>
        this.http.post<UserResponse>(
          `${this.url}/google/authenticate`,
          { idToken },
          { withCredentials: true }
        )
      ),
      map((response) => response.data),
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
    return this.readSession(
      this.http
        .get<SessionResponse>(`${this.url}/validate`, { withCredentials: true })
        .pipe(map((response) => response.data))
    ).pipe(finalize(() => this._sessionAnswered.next(true)));
  }

  /** Restores the session on startup, without making the page wait for it. */
  checkSession(): void {
    this.sessionCheck$ = this.validateSession().pipe(
      catchError(() => of(null)), // Not logged in
      shareReplay(1)
    );
    this.sessionCheck$.subscribe();
  }

  deleteAccount(userId: string): Observable<{ message: string }> {
    return this.http
      .delete<{
        message: string;
      }>(`${this.url}/delete/${userId}`, { withCredentials: true })
      .pipe(tap(() => this.changeSession(null)));
  }

  logout(): Observable<{ message: string }> {
    return this.http
      .post<{
        message: string;
      }>(`${this.url}/logout`, {}, { withCredentials: true })
      .pipe(tap(() => this.changeSession(null)));
  }
}
