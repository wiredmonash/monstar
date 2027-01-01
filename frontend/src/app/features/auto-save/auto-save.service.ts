import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { StudentKeyService } from '@features/users/student-key.service';
import { ACCOUNT_KEY, UserService } from '@features/users/user.service';
import { environment } from 'environments/environment';
import {
  combineLatest,
  distinctUntilChanged,
  filter,
  firstValueFrom,
  map,
  Observable,
  timeout,
} from 'rxjs';
import { AutoSave, readUnsent, remove, unsentKey } from './auto-save';
import { Known, SaveApi, SaveKind, SaveName } from './auto-save.types';

const NAMES: SaveName[] = ['grades', 'timetable'];
const MOST_WAIT = 20_000;

const answerOf = <T>(request: Observable<T>) =>
  firstValueFrom(request.pipe(timeout(MOST_WAIT)));

const isDeleted = (error: unknown) =>
  error instanceof HttpErrorResponse &&
  error.status === 404 &&
  error.error?.message === 'User not found';

const isSave = (raw: unknown): raw is Omit<Known, 'version'> =>
  typeof raw === 'object' && raw !== null && 'data' in raw;

@Injectable({ providedIn: 'root' })
export class AutoSaveService {
  private readonly http = inject(HttpClient);
  private readonly users = inject(UserService);
  private readonly studentKey = inject(StudentKeyService);
  private readonly opened = new Map<SaveName, AutoSave<unknown>>();
  private account: string | null | undefined;

  private readonly api: SaveApi = {
    get: async (userId, name) => {
      const answer = this.http.get<Known<string>>(this.url(userId, name));
      return this.decrypt(userId, await this.ask(userId, answer));
    },
    put: async (userId, name, { version, data, edits }) => {
      const answer = this.http.put<Known>(this.url(userId, name), {
        version,
        data: await this.studentKey.encrypt(userId, { data, edits }),
      });
      try {
        return await this.ask(userId, answer);
      } catch (error) {
        if (!(error instanceof HttpErrorResponse) || error.status !== 409)
          throw error;
        throw new HttpErrorResponse({
          status: 409,
          error: await this.decrypt(userId, error.error),
        });
      }
    },
  };

  constructor() {
    combineLatest([this.users.currentUser$, this.users.sessionAnswered$])
      .pipe(
        filter(([, answered]) => !!answered),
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
    if (known?.isFor(kind)) return known;
    const save = new AutoSave(kind, this.api);
    this.opened.set(kind.name, save);
    const userId = this.stillSignedIn();
    if (userId || this.account !== undefined) save.switchTo(userId);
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

  async forget(userId: string) {
    for (const name of NAMES) {
      remove(unsentKey(name, userId));
      this.opened.get(name)?.forget(userId);
    }
    await this.studentKey.forget(userId);
  }

  private async ask<T>(userId: string, request: Observable<T>): Promise<T> {
    try {
      if (this.account === undefined)
        await answerOf(this.users.validateSession());
      if (this.account !== userId)
        throw new Error('Signed out in the meantime');
      return await answerOf(request);
    } catch (error) {
      if (isDeleted(error) && this.stillSignedIn() === userId)
        this.accountDeleted(userId);
      throw error;
    }
  }

  private accountDeleted(userId: string) {
    this.users.accountDeleted();
    void this.forget(userId);
    this.opened.forEach((save) => save.end('deleted'));
  }

  private async decrypt(
    userId: string,
    { version, data }: Known<string>
  ): Promise<Known> {
    if (data === null) return { version, data };
    const save = await this.studentKey.decrypt(userId, data);
    return { version, ...(isSave(save) ? save : { data: save }) };
  }

  private async sendRaw(userId: string, name: SaveName): Promise<boolean> {
    const key = unsentKey(name, userId);
    const unsent = readUnsent(key);
    if (!unsent) return true;
    const { base, data, edits } = unsent;
    const { version } = base;
    try {
      await this.api.put(userId, name, { version, data, edits });
    } catch (error) {
      const arrived =
        error instanceof HttpErrorResponse &&
        error.status === 409 &&
        error.error?.edits?.includes(edits[0]);
      if (!arrived) return false;
    }
    remove(key);
    return true;
  }

  private wake() {
    this.switchAll();
    this.opened.forEach((save) => save.wake());
  }

  private switchAll() {
    const userId = this.stillSignedIn();
    this.opened.forEach((save) => save.switchTo(userId));
  }

  private stillSignedIn(): string | null {
    const last = this.users.lastAccount;
    const { account = last } = this;
    const isLast = last === null || last === account;
    return (isLast && account) || null;
  }

  private url(userId: string, name: SaveName) {
    return `${environment.apiV2Url}/users/${userId}/${name}`;
  }
}
