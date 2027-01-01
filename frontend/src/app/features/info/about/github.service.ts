import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, EMPTY, filter, map, Observable } from 'rxjs';
import { Contributor, GitHubAccount } from './about.types';
import { CONTRIBUTORS } from './contributors';

const CONTRIBUTORS_URL =
  'https://api.github.com/repos/wiredmonash/monstar/contributors';

@Injectable({
  providedIn: 'root',
})
export class GitHubService {
  private readonly http = inject(HttpClient);

  getContributors(): Observable<Contributor[]> {
    return this.http
      .get<GitHubAccount[]>(CONTRIBUTORS_URL, { params: { per_page: 100 } })
      .pipe(
        map((accounts) =>
          accounts
            .filter(
              ({ type, contributions }) => type === 'User' && contributions > 0
            )
            .map(({ login, contributions }) => ({
              name: login,
              ...CONTRIBUTORS.find((person) => person.login === login),
              login,
              contributions,
            }))
        ),
        filter((people) => people.length > 0),
        catchError(() => EMPTY)
      );
  }
}
