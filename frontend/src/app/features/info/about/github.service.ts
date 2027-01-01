import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, EMPTY, expand, filter, map, Observable, scan } from 'rxjs';
import { Contributor, GitHubAccount } from './about.types';
import { CONTRIBUTORS } from './contributors';

const CONTRIBUTORS_URL =
  'https://api.github.com/repos/wiredmonash/monstar/contributors';
const PAGE_SIZE = 100;

@Injectable({
  providedIn: 'root',
})
export class GitHubService {
  private readonly http = inject(HttpClient);

  getContributors(): Observable<Contributor[]> {
    return this.getPage(1).pipe(
      expand((accounts, i) =>
        accounts.length === PAGE_SIZE ? this.getPage(i + 2) : EMPTY
      ),
      scan((all, accounts) => [...all, ...accounts]),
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

  private getPage(page: number): Observable<GitHubAccount[]> {
    return this.http.get<GitHubAccount[]>(CONTRIBUTORS_URL, {
      params: { per_page: PAGE_SIZE, page },
    });
  }
}
