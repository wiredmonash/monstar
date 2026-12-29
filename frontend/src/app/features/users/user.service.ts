import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { AuthState, IUser } from './user.schema';
import { environment } from 'environments/environment';
import {
  BehaviorSubject,
  catchError,
  defer,
  finalize,
  map,
  Observable,
  of,
  shareReplay,
  switchMap,
  tap,
} from 'rxjs';

interface UserResponse {
  message: string;
  data: IUser;
}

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

  // Until the startup session check answers, no user can mean not known yet
  readonly sessionChecked = signal(false);
  private sessionCheck$: Observable<unknown> = of(null);

  // Goes up on every sign-in and sign-out, so that late answers can be ignored
  private sessionNumber = 0;
  // The session that the token refresh in flight was sent for, if any
  private refreshingSession: number | null = null;

  private _authState = new BehaviorSubject<AuthState>('logged out');
  authState$: Observable<AuthState> = this._authState.asObservable();
  get currentAuthStateValue(): AuthState {
    return this._authState.getValue();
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
    this.changeSession(null);
    this._authState.next('logged out');
  }

  /** Sets the user after a sign-in or sign-out. */
  private changeSession(user: IUser | null): void {
    this.sessionNumber++;
    this._currentUser.next(user);
  }

  /** Sets the user from a read, unless someone signed in or out meanwhile. */
  private readSession<T extends IUser | null>(
    request: Observable<T>
  ): Observable<T> {
    return defer(() => {
      const session = this.sessionNumber;
      return request.pipe(
        tap((user) => {
          if (session === this.sessionNumber) this._currentUser.next(user);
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
    return this.readSession(
      this.http.get<IUser>(`${this.url}/me`, { withCredentials: true })
    );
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

  /**
   * Waits for the startup check first. If the check refreshed the tokens after
   * the sign-in, its cookies would replace the new user's.
   */
  googleAuthenticate(idToken: string): Observable<IUser> {
    return this.sessionCheck$.pipe(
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
        .get<{
          message: string;
          data: IUser | null;
        }>(`${this.url}/validate`, { withCredentials: true })
        .pipe(map((response) => response.data))
    );
  }

  /** Restores the session on startup, without making the page wait for it. */
  checkSession(): void {
    this.sessionCheck$ = this.validateSession().pipe(
      catchError(() => of(null)), // Not logged in
      finalize(() => this.sessionChecked.set(true)),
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
