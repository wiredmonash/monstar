import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { dropDraftsOf } from '@features/reviews/review-form/review-draft.helper';
import { StudentKeyService } from './student-key.service';
import { AuthState, IUser } from './user.schema';
import { environment } from 'environments/environment';
import {
  BehaviorSubject,
  catchError,
  defer,
  distinctUntilChanged,
  filter,
  finalize,
  map,
  Observable,
  of,
  shareReplay,
  skip,
  switchMap,
  tap,
} from 'rxjs';

interface UserResponse {
  message: string;
  data: IUser;
}

export const ACCOUNT_KEY = 'signedInAccount';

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

  private sessionCheck$: Observable<unknown> = of(null);
  private sessionNumber = 0;
  private refreshingSession: number | null = null;
  private sessionLost = false;

  constructor() {
    this._currentUser
      .pipe(
        map((user) => user?._id ?? ''),
        distinctUntilChanged(),
        skip(1),
        filter(() => !this.sessionLost)
      )
      .subscribe((id) => {
        try {
          localStorage.setItem(ACCOUNT_KEY, id);
        } catch {
          try {
            localStorage.removeItem(ACCOUNT_KEY);
          } catch {
            return;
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
   * Does nothing if someone signed in or out after that refresh was sent.
   */
  clearSession(): void {
    const session = this.refreshingSession ?? this.sessionNumber;
    if (session === this.sessionNumber) this.loseSession();
  }

  private loseSession(): void {
    this.sessionLost = true;
    this.changeSession(null);
    this.sessionLost = false;
    this._authState.next('logged out');
    this._sessionAnswered.next(true);
  }

  private changeSession(user: IUser | null): void {
    this.sessionNumber++;
    this._currentUser.next(user);
  }

  accountDeleted(): void {
    this.changeSession(null);
    this._sessionAnswered.next(true);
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
    return this.sessionCheck$.pipe(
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
      tap((user) => {
        this.loseSession();
        this.changeSession(user);
      })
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
    const before = this.currentUserValue;
    return this.http
      .get<{
        message: string;
        data: IUser | null;
      }>(`${this.url}/validate`, { withCredentials: true })
      .pipe(
        map((response) => response.data),
        tap({
          next: (user) => {
            if (this.currentUserValue !== before) return;
            this._currentUser.next(user);
            this._sessionAnswered.next(true);
          },
          error: ({ status }: HttpErrorResponse) => {
            if (!this._sessionAnswered.value)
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
