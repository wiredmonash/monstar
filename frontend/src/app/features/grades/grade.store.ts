import { computed, inject, Injectable, signal } from '@angular/core';
import { ACCOUNT_KEY, UserService } from '@features/users/user.service';
import { combineLatest, distinctUntilChanged, filter, map } from 'rxjs';
import {
  EMPTY_RECORD,
  GradeRecord,
  nextId,
  parseRecord,
  RecordUnit,
} from './grade-record';

// The record made signed out. An account's own record adds the user's id.
const KEY = 'gradeRecord';
const keyOf = (userId: string | null) => (userId ? `${KEY}.${userId}` : KEY);
// Where a record this version cannot read is kept, so nothing is lost
const unreadable = (key: string) => `${key}.unreadable`;

/**
 * The student's grades. They live in this browser's local storage and are
 * never sent anywhere.
 *
 * Each account has its own record, so people who share a browser do not see
 * each other's. An account without one is offered the record made signed out,
 * and takes it over with its first edit.
 */
@Injectable({ providedIn: 'root' })
export class GradeStore {
  private readonly userId = signal<string | null>(null);
  /** Until it is known who is signed in, there is no record to show or edit. */
  readonly ready = signal(false);
  readonly signedIn = computed(() => this.userId() !== null);
  /** The record belongs to the signed-in user, not to whoever was signed out. */
  readonly owned = signal(false);

  private readonly state = signal(EMPTY_RECORD);
  readonly record = this.state.asReadonly();

  /** False when the browser refused to save, such as with storage blocked. */
  readonly saved = signal(true);

  /** True when part of the saved record could not be read. */
  readonly damaged = signal(false);

  private readonly before = signal<GradeRecord | null>(null);
  readonly canUndo = computed(() => this.before() !== null);

  constructor() {
    let account: string | null = null;
    const users = inject(UserService);
    combineLatest([users.currentUser$, users.sessionAnswered$])
      .pipe(
        filter(([, answered]) => answered),
        map(([user]) => user?._id ?? null),
        distinctUntilChanged()
      )
      .subscribe((userId) => {
        account = userId;
        this.switchTo(this.stillSignedIn(userId));
        this.ready.set(true);
      });
    // Another tab saved: take its record, or this tab would overwrite it
    window.addEventListener('storage', ({ key }) => {
      if (!this.ready()) return;
      if (key === ACCOUNT_KEY) {
        this.switchTo(this.stillSignedIn(account));
        return;
      }
      const shown = this.owned() ? [] : [KEY];
      if ([null, keyOf(this.userId()), ...shown].includes(key)) this.load();
    });
  }

  update(change: Partial<GradeRecord>) {
    this.before.set(null);
    this.save({ ...this.state(), ...change });
  }

  addUnit(unit: Pick<RecordUnit, 'code' | 'name' | 'level' | 'creditPoints'>) {
    const { units } = this.state();
    const id = nextId(units);
    const added: RecordUnit = {
      ...unit,
      id,
      tasks: [],
      mark: null,
      outcome: null,
      guess: null,
    };
    this.update({ units: [added, ...units] });
    return id;
  }

  updateUnit(unit: RecordUnit) {
    this.update({
      units: this.state().units.map((old) => (old.id === unit.id ? unit : old)),
    });
  }

  removeUnit(id: number) {
    this.replace({
      ...this.state(),
      units: this.state().units.filter((unit) => unit.id !== id),
    });
  }

  /** Swaps the whole record. `undo` brings the old one back. */
  replace(record: GradeRecord) {
    const old = this.state();
    this.save(record);
    this.before.set(old);
  }

  undo() {
    const old = this.before();
    if (old) this.update(old);
  }

  /** Makes a record entered signed out the signed-in user's own. */
  claim() {
    this.update({});
  }

  clear() {
    this.replace(EMPTY_RECORD);
    this.damaged.set(false);
  }

  /** Deletes the record of a deleted account, which nobody could open again. */
  forget(userId: string) {
    const key = keyOf(userId);
    try {
      localStorage.removeItem(key);
      localStorage.removeItem(unreadable(key));
    } catch {
      // With storage blocked there is no record to delete
    }
  }

  private save(record: GradeRecord) {
    const userId = this.userId();
    this.state.set(record);
    this.saved.set(this.write(keyOf(userId), JSON.stringify(record)));
    if (!userId || this.owned() || !this.saved()) return;
    // The account has taken the record over, so the next person must not see it
    this.owned.set(true);
    localStorage.removeItem(KEY);
  }

  /** This tab's user, or null if another tab has since signed them out. */
  private stillSignedIn(userId: string | null): string | null {
    try {
      const account = localStorage.getItem(ACCOUNT_KEY);
      return account === null || account === userId ? userId : null;
    } catch {
      return userId;
    }
  }

  private switchTo(userId: string | null) {
    const arriving = !this.userId() && userId;
    if (this.ready() && this.userId() === userId) return;
    this.userId.set(userId);
    // A record the browser would not save exists only here. Signing in must
    // not lose it, unless the account has its own.
    if (arriving && !this.saved() && !this.read(keyOf(userId))) return;
    this.saved.set(true);
    this.load();
  }

  private load() {
    this.damaged.set(false);
    const own = this.userId() && this.read(keyOf(this.userId()));
    this.before.set(null);
    this.owned.set(!!own);
    this.state.set(own || this.read(KEY) || EMPTY_RECORD);
  }

  private write(key: string, value: string): boolean {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }

  private read(key: string): GradeRecord | null {
    let json: string | null = null;
    try {
      json = localStorage.getItem(key);
      return json ? parseRecord(json) : null;
    } catch {
      if (!json) return null;
      this.write(unreadable(key), json);
      this.damaged.set(true);
    }
    try {
      return parseRecord(json, true);
    } catch {
      return EMPTY_RECORD;
    }
  }
}
