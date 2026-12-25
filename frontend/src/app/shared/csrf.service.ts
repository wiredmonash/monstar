import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import {
  BehaviorSubject,
  finalize,
  map,
  Observable,
  of,
  shareReplay,
  tap,
} from 'rxjs';
import { environment } from 'environments/environment';

@Injectable({
  providedIn: 'root',
})
export class CsrfService {
  private url = environment.apiUrl;
  private csrfToken = new BehaviorSubject<string | null>(null);
  private tokenFetch$: Observable<string> | null = null;

  constructor(private http: HttpClient) {}

  /**
   * Fetches a new CSRF token from the backend, or joins the fetch in flight.
   * The fetch runs to the end even if every caller unsubscribes.
   */
  fetchToken(): Observable<string> {
    this.tokenFetch$ ??= this.http
      .get<{ csrfToken: string }>(`${this.url}/csrf-token`, {
        withCredentials: true,
      })
      .pipe(
        map((response) => response.csrfToken),
        tap((token) => this.csrfToken.next(token)),
        finalize(() => (this.tokenFetch$ = null)),
        shareReplay(1)
      );
    return this.tokenFetch$;
  }

  /**
   * Ensures a valid CSRF token is available
   * Fetches a new token if none exists
   */
  ensureToken(): Observable<string> {
    const currentToken = this.csrfToken.value;
    return currentToken ? of(currentToken) : this.fetchToken();
  }

  /**
   * Clears the current CSRF token
   */
  clearToken(): void {
    this.csrfToken.next(null);
  }
}
