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
  dropMoved,
  Known,
  local,
  movedKey,
  readJson,
  remove,
  SaveKind,
  SaveName,
  session,
  Unsent,
  unsentKey,
} from './save-kind';
import { SaveApi, StudentSave } from './student-save';

const NAMES: SaveName[] = ['grades', 'plans'];
// A request that never ends would hold up every save after it
const MOST_WAIT = 20_000;

/**
 * Marks and course plans: saved to the account of a signed-in student, or in
 * the browser of one who is signed out.
 */
@Injectable({ providedIn: 'root' })
export class StudentSaves {
  private readonly http = inject(HttpClient);
  private readonly users = inject(UserService);
  private readonly opened = new Map<SaveName, StudentSave<unknown>>();
  /** Undefined until the first session check has ended. */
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

  /** The student's data of one kind. Every caller gets the same one. */
  open<T>(kind: SaveKind<T>): StudentSave<T> {
    const known = this.opened.get(kind.name);
    if (known) return known as unknown as StudentSave<T>;
    const save = new StudentSave(kind, this.api);
    this.opened.set(kind.name, save as unknown as StudentSave<unknown>);
    if (this.account !== undefined) save.switchTo(this.stillSignedIn());
    return save;
  }

  /**
   * Sends what the account has not saved yet, also for pages that were not
   * opened. False if some of it could not be sent. For just before sign-out.
   */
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

  /** Leaves nothing of an account in this browser. */
  forget(userId: string) {
    for (const name of NAMES) {
      remove(local, unsentKey(name, userId));
      remove(session, movedKey(name, userId));
      this.opened.get(name)?.forget(userId);
    }
  }

  private async sendRaw(userId: string, name: SaveName): Promise<boolean> {
    const key = unsentKey(name, userId);
    const unsent = readJson(local, key) as Unsent | null;
    if (!unsent) return true;
    const { base, data } = unsent;
    try {
      await this.api.put(userId, name, { version: base.version, data });
    } catch (error) {
      // Its own page has to merge it, unless that save had arrived after all
      const arrived =
        error instanceof HttpErrorResponse &&
        error.status === 409 &&
        same(error.error?.data, data);
      if (!arrived) return false;
    }
    remove(local, key);
    return true;
  }

  private wake() {
    this.opened.forEach((save) => save.wake());
  }

  private switchAll() {
    if (this.account === undefined) return;
    const userId = this.stillSignedIn();
    // Also of kinds whose page this tab has not opened
    for (const name of NAMES) dropMoved(name, userId);
    this.opened.forEach((save) => save.switchTo(userId));
  }

  /** This tab's user, or null if another tab has since signed them out. */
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
    return `${environment.apiV2Url}/users/${userId}/saves/${name}`;
  }
}
