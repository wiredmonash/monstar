import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { ACCOUNT_KEY, UserService } from '@features/users/user.service';
import { environment } from 'environments/environment';
import {
  combineLatest,
  distinctUntilChanged,
  filter,
  firstValueFrom,
  map,
  timeout,
} from 'rxjs';
import { same } from './merge';
import {
  Known,
  readJson,
  remove,
  SaveKind,
  SaveName,
  Unsent,
  unsentKey,
} from './save-kind';
import { SaveApi, AutoSave } from './auto-save';

const NAMES: SaveName[] = ['grades', 'planning'];
const MOST_WAIT = 20_000;

@Injectable({ providedIn: 'root' })
export class AutoSaveService {
  private readonly http = inject(HttpClient);
  private readonly users = inject(UserService);
  private readonly opened = new Map<SaveName, AutoSave<unknown>>();
  private account: string | null | undefined;

  private readonly api: SaveApi = {
    get: (userId, name) =>
      firstValueFrom(
        this.http.get<Known>(this.url(userId, name)).pipe(timeout(MOST_WAIT))
      ),
    put: (userId, name, save) =>
      firstValueFrom(
        this.http
          .put<Known>(this.url(userId, name), save)
          .pipe(timeout(MOST_WAIT))
      ),
  };

  constructor() {
    combineLatest([this.users.currentUser$, this.users.sessionAnswered$])
      .pipe(
        filter(([, answered]) => answered),
        map(([user]) => user?._id ?? null),
        distinctUntilChanged()
      )
      .subscribe((userId) => {
        this.account = userId;
        this.switchAll();
      });
    window.addEventListener('storage', (event) => {
      if (event.key === ACCOUNT_KEY) this.switchAll();
      else this.opened.forEach((save) => save.followTab(event));
    });
    window.addEventListener('online', () => this.wake());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.wake();
      else this.opened.forEach((save) => save.sendNow());
    });
  }

  open<T>(kind: SaveKind<T>): AutoSave<T> {
    const known = this.opened.get(kind.name);
    if (known) return known as unknown as AutoSave<T>;
    const save = new AutoSave(kind, this.api);
    this.opened.set(kind.name, save as unknown as AutoSave<unknown>);
    if (this.account !== undefined) save.switchTo(this.stillSignedIn());
    return save;
  }

  async flush(): Promise<boolean> {
    const userId = this.users.getId();
    if (!userId) return true;
    const sent = await Promise.all(
      NAMES.map(
        (name) => this.opened.get(name)?.flush() ?? this.sendRaw(userId, name)
      )
    );
    return sent.every(Boolean);
  }

  forget(userId: string) {
    for (const name of NAMES) {
      remove(unsentKey(name, userId));
      this.opened.get(name)?.forget(userId);
    }
  }

  private async sendRaw(userId: string, name: SaveName): Promise<boolean> {
    const key = unsentKey(name, userId);
    const unsent = readJson(key) as Unsent | null;
    if (!unsent) return true;
    const { base, data } = unsent;
    try {
      await this.api.put(userId, name, { version: base.version, data });
    } catch (error) {
      const arrived =
        error instanceof HttpErrorResponse &&
        error.status === 409 &&
        same(error.error?.data, data);
      if (!arrived) return false;
    }
    remove(key);
    return true;
  }

  private wake() {
    this.opened.forEach((save) => save.wake());
  }

  private switchAll() {
    if (this.account === undefined) return;
    const userId = this.stillSignedIn();
    this.opened.forEach((save) => save.switchTo(userId));
  }

  private stillSignedIn(): string | null {
    const userId = this.account ?? null;
    try {
      const account = localStorage.getItem(ACCOUNT_KEY);
      return account === null || account === userId ? userId : null;
    } catch {
      return userId;
    }
  }

  private url(userId: string, name: SaveName) {
    return `${environment.apiV2Url}/users/${userId}/${name}`;
  }
}
