import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { AuthState, IUser } from './user.schema';
import { environment } from 'environments/environment';
import {
  BehaviorSubject,
  distinctUntilChanged,
  filter,
  finalize,
  map,
  Observable,
  skip,
  tap,
} from 'rxjs';

interface UserResponse {
  message: string;
  data: IUser;
}

/**
 * Local storage key for the id of the account signed in on this browser, empty
 * once signed out. Other tabs only learn of either through it.
 */
export const ACCOUNT_KEY = 'signedInAccount';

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

  private _authState = new BehaviorSubject<AuthState>('logged out');
  authState$: Observable<AuthState> = this._authState.asObservable();
  get currentAuthStateValue(): AuthState {
    return this._authState.getValue();
  }

  private _sessionAnswered = new BehaviorSubject(false);
  /** False until the first session check ends: no user can mean not known yet. */
  sessionAnswered$: Observable<boolean> = this._sessionAnswered.asObservable();

  private sessionLost = false;

  constructor() {
    this._currentUser
      .pipe(
        map((user) => user?._id ?? ''),
        distinctUntilChanged(),
        // Nobody has signed in or out yet
        skip(1),
        filter(() => !this.sessionLost)
      )
      .subscribe((id) => {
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
      });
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
   */
  clearSession(): void {
    // Not for other tabs: one of them may have won the race to refresh
    this.sessionLost = true;
    this._currentUser.next(null);
    this.sessionLost = false;
    this._authState.next('logged out');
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
    return this.http
      .get<IUser>(`${this.url}/me`)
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
      }>(`${this.url}/update/${userId}`, { username })
      .pipe(
        map((res) => res.username),
        tap((newUsername) => {
          const user = this._currentUser.value;
          if (user) this._currentUser.next({ ...user, username: newUsername });
        })
      );
  }

  googleAuthenticate(idToken: string): Observable<IUser> {
    return this.http
      .post<UserResponse>(
        `${this.url}/google/authenticate`,
        { idToken },
        { withCredentials: true }
      )
      .pipe(
        map((response) => response.data),
        tap((user) => {
          // Another tab may have signed out this same user, who is back now
          this.clearSession();
          this._currentUser.next(user);
        })
      );
  }

  refreshToken() {
    return this.http.post(`${this.url}/refresh`, {}, { withCredentials: true });
  }

  /** Emits null for a visitor who is signed out. */
  validateSession(): Observable<IUser | null> {
    return this.http
      .get<{
        message: string;
        data: IUser | null;
      }>(`${this.url}/validate`, { withCredentials: true })
      .pipe(
        map((response) => response.data),
        tap((user) => {
          this._currentUser.next(user);
        }),
        finalize(() => this._sessionAnswered.next(true))
      );
  }

  deleteAccount(userId: string): Observable<{ message: string }> {
    return this.http
      .delete<{
        message: string;
      }>(`${this.url}/delete/${userId}`, { withCredentials: true })
      .pipe(
        tap(() => {
          this._currentUser.next(null);
        })
      );
  }

  logout(): Observable<{ message: string }> {
    return this.http
      .post<{
        message: string;
      }>(`${this.url}/logout`, {}, { withCredentials: true })
      .pipe(
        tap(() => {
          this._currentUser.next(null);
        })
      );
  }
}
