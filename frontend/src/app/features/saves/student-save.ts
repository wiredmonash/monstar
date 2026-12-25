import { HttpErrorResponse } from '@angular/common/http';
import { computed, signal } from '@angular/core';
import { same, Side, textOf } from './merge';
import {
  Known,
  keysOf,
  local,
  movedKey,
  notMineKey,
  readJson,
  remove,
  SaveKind,
  SaveName,
  SaveStatus,
  session,
  Unsent,
  unsentKey,
  writeText,
} from './save-kind';

export interface SaveApi {
  get(userId: string, name: SaveName): Promise<Known>;
  put(userId: string, name: SaveName, save: Known): Promise<Known>;
}

const SEND_AFTER = 1000;
// Another tab is about to send it. This one does if that tab is gone.
const SEND_FOR_OTHER_TAB_AFTER = 5000;
const RETRY_AFTER = [5_000, 15_000, 60_000, 300_000];
const LOOK_AGAIN_AFTER = 30_000;

/** The server's copy, checked. */
interface Confirmed<T> {
  version: number;
  data: T | null;
}

/** What a move to the account did, which is what it takes to undo it. */
interface Move<T> {
  browser: T;
  before: T | null;
  after: T;
}

type Clash<T> =
  | { moving: false; base: T | null }
  | { moving: true; browser: T; before: T };

/**
 * One kind of data of the student: in this browser while signed out, in the
 * account while signed in.
 *
 * Nothing of an account stays in the browser once the account has it. Only
 * edits the server has not confirmed do, so a failed save loses nothing.
 */
export class StudentSave<T> {
  private readonly state = signal<T | null>(null);
  /** Null when nothing is saved. Changes by itself too, such as at sign-in. */
  readonly data = this.state.asReadonly();

  private readonly current = signal<SaveStatus>('checking');
  readonly status = this.current.asReadonly();
  /** Whether `set` works. */
  readonly ready = computed(
    () => !['checking', 'unreached', 'clash'].includes(this.current())
  );

  private readonly clashing = signal<string[]>([]);
  /** What the student has to pick a side for with `settle`. */
  readonly clashes = this.clashing.asReadonly();

  private readonly hasMoved = signal(false);
  /** Data of this browser went to the account. `undoMove` puts it back. */
  readonly moved = this.hasMoved.asReadonly();

  private readonly isDamaged = signal(false);
  /** Some of what was in this browser could not be read. */
  readonly damaged = this.isDamaged.asReadonly();

  private readonly leftUnsent = signal(false);
  /** Signed out, with edits here that an account has yet to save. */
  readonly signInToSave = this.leftUnsent.asReadonly();

  private userId: string | null | undefined;
  /** Goes up when the account changes, so late answers can be told apart. */
  private turn = 0;
  private known: Confirmed<T> | null = null;
  private dirty = false;
  private sending: Promise<void> | null = null;
  private timer?: ReturnType<typeof setTimeout>;
  private failures = 0;
  private lookedAt = 0;
  /**
   * The states this tab's edits went through since the last confirmed save. If
   * the server has one of these, its answer got lost, and nothing clashes.
   */
  private readonly passed = new Set<string>();
  private clash: Clash<T> | null = null;
  private move: Move<T> | null = null;
  /** Signed-out data the browser refused to save, so it exists only here. */
  private carried: T | null = null;
  private dropBrowserCopy = false;

  constructor(
    private readonly kind: SaveKind<T>,
    private readonly api: SaveApi
  ) {}

  /* ------------------------------- The page ------------------------------- */

  set(data: T) {
    if (!this.ready()) return;
    if (this.userId) {
      this.edit(data);
      this.sendIn(SEND_AFTER);
      return;
    }
    this.state.set(data);
    // Edited since an account turned it down, so it may be that account's now
    remove(local, notMineKey(this.kind.name));
    this.current.set(
      writeText(local, this.kind.browserKey, JSON.stringify(data))
        ? 'browser'
        : 'blocked'
    );
  }

  /** Ends a clash. Whatever does not clash is kept from both sides. */
  settle(prefer: Side) {
    const clash = this.clash;
    if (!clash || !this.known) return;
    this.endClash();
    if (clash.moving) {
      const { browser, before } = clash;
      const { data } = this.kind.merge(null, browser, before, prefer);
      this.finishMove({ browser, before, after: data });
      return;
    }
    const mine = this.state()!;
    const theirs = this.known.data!;
    this.edit(this.kind.merge(clash.base, mine, theirs, prefer).data);
    this.sendIn(0);
    this.moveIn();
  }

  retry() {
    if (this.known) void this.send();
    else if (this.userId) void this.load();
  }

  /**
   * Takes what was moved out of the account again and leaves it in the
   * browser, for the student it belongs to. Later edits stay in the account.
   */
  undoMove() {
    const clash = this.clash;
    if (!this.userId || !this.known || (clash && !clash.moving)) return;
    const move = this.move;
    const browser = clash?.browser ?? move?.browser;
    if (!browser) return;

    // Another tab may have been signed out and saved there since
    const there = this.readBrowser();
    const back =
      there && !this.kind.isEmpty(there)
        ? this.kind.merge(null, browser, there).data
        : browser;
    if (!writeText(local, this.kind.browserKey, JSON.stringify(back))) return;
    this.dropBrowserCopy = false;
    const names = readJson(local, notMineKey(this.kind.name));
    writeText(
      local,
      notMineKey(this.kind.name),
      JSON.stringify([...(Array.isArray(names) ? names : []), this.userId])
    );
    this.keepMove();

    if (clash) {
      this.endClash();
      return;
    }
    const { before, after } = move!;
    const without = before ?? this.kind.empty;
    const now = this.state()!;
    this.edit(
      same(now, after) ? without : this.kind.merge(after, now, without).data
    );
    this.sendIn(0);
  }

  /** The student is fine with the move, so `undoMove` can go. */
  keepMove() {
    this.move = null;
    this.hasMoved.set(false);
    if (this.userId) remove(session, movedKey(this.kind.name, this.userId));
  }

  /* ------------------------------ The service ----------------------------- */

  switchTo(userId: string | null) {
    if (this.userId === userId) return;
    this.carried =
      this.userId === null && this.current() === 'blocked'
        ? this.state()
        : null;
    this.reset();
    this.userId = userId;
    // The way back holds account data, so it goes with the account
    const { name } = this.kind;
    const own = userId && movedKey(name, userId);
    for (const key of keysOf(session, movedKey(name, '')))
      if (key !== own) remove(session, key);

    this.leftUnsent.set(false);
    if (!userId) {
      this.openBrowser();
      return;
    }
    this.move = readJson(session, movedKey(name, userId)) as Move<T> | null;
    this.hasMoved.set(this.move !== null);
    this.current.set('checking');
    void this.load();
  }

  /** Sends what is unsent. False if it could not. */
  async flush(): Promise<boolean> {
    if (!this.known) return !this.userId || !this.readUnsent();
    // A save that meets a newer one is merged, and then sent again
    for (let tries = 0; tries < 3 && this.dirty; tries++) {
      await this.send();
      if (this.current() !== 'saving') break;
    }
    return !this.dirty;
  }

  /** Drops an account's unsent edits, and stops sending them. */
  forget(userId: string) {
    remove(local, unsentKey(this.kind.name, userId));
    remove(session, movedKey(this.kind.name, userId));
    if (this.userId === userId) {
      this.reset();
      this.current.set('checking');
    } else if (this.userId === null) this.lookForUnsent();
  }

  /** Another tab changed local storage. A null key means it was cleared. */
  followTab({ key, oldValue, newValue }: StorageEvent) {
    const { name, browserKey } = this.kind;
    if (this.userId === null) {
      if (key === null || key === browserKey) this.openBrowser();
      else if (key.startsWith(unsentKey(name, ''))) this.lookForUnsent();
      return;
    }
    if (!this.userId || !this.known || key !== unsentKey(name, this.userId))
      return;

    if (newValue !== null) {
      const unsent = this.readUnsent();
      if (!unsent) return;
      this.endClash();
      this.passed.add(textOf(this.state())).add(textOf(unsent.data));
      if (unsent.base.version >= this.known.version) this.known = unsent.base;
      this.state.set(unsent.data);
      this.dirty = true;
      this.current.set('saving');
      this.sendIn(SEND_FOR_OTHER_TAB_AFTER);
      return;
    }
    // Saved by the other tab, unless this one went on with it since
    if (this.dirty && !this.clash) {
      const old = this.parseUnsent(oldValue);
      if (!old || !same(old.data, this.state())) return;
    }
    clearTimeout(this.timer);
    if (this.clash) {
      this.endClash();
      this.state.set(this.known.data);
    }
    this.dirty = false;
    void this.load();
  }

  /** The student came back to this tab, or is online again. */
  wake() {
    if (!this.userId) return;
    if (!this.known || this.dirty) {
      if (this.current() !== 'refused') this.retry();
    } else if (Date.now() - this.lookedAt > LOOK_AGAIN_AFTER) void this.load();
  }

  /** The tab may be closed next, so there is no waiting for more edits. */
  sendNow() {
    if (this.dirty && this.current() === 'saving') void this.send();
  }

  /* ------------------------------- Signed out ------------------------------ */

  private openBrowser() {
    this.isDamaged.set(false);
    this.state.set(this.readBrowser());
    this.current.set('browser');
    this.lookForUnsent();
  }

  private lookForUnsent() {
    const start = unsentKey(this.kind.name, '');
    this.leftUnsent.set(keysOf(local, start).length > 0);
  }

  private readBrowser(): T | null {
    const { browserKey, read, repair } = this.kind;
    let text: string | null = null;
    try {
      text = localStorage.getItem(browserKey);
      return text ? read(JSON.parse(text)) : null;
    } catch {
      if (!text) return null;
    }
    // Kept as it is, so that nothing is lost for good
    writeText(local, `${browserKey}.unreadable`, text);
    this.isDamaged.set(true);
    try {
      return repair?.(JSON.parse(text)) ?? null;
    } catch {
      return null;
    }
  }

  /* ------------------------------- Signed in ------------------------------- */

  private reset() {
    this.turn++;
    clearTimeout(this.timer);
    this.known = null;
    this.dirty = false;
    this.sending = null;
    this.failures = 0;
    this.passed.clear();
    this.clash = null;
    this.move = null;
    this.dropBrowserCopy = false;
    this.clashing.set([]);
    this.hasMoved.set(false);
    this.isDamaged.set(false);
    this.state.set(null);
  }

  private async load() {
    const { turn } = this;
    this.lookedAt = Date.now();
    clearTimeout(this.timer);
    let answer: Known;
    try {
      answer = await this.api.get(this.userId!, this.kind.name);
    } catch {
      if (turn === this.turn) this.notLoaded();
      return;
    }
    if (turn !== this.turn) return;

    if (this.known) {
      if (this.dirty || this.clash) return;
      if (answer.version > this.known.version && !this.take(answer)) return;
      this.state.set(this.known.data);
      this.current.set('account');
      return;
    }
    if (!this.take(answer)) return;
    this.failures = 0;
    const unsent = this.readUnsent();
    if (unsent) {
      this.state.set(unsent.data);
      this.dirty = true;
      this.reconcile(unsent.base.data);
    } else {
      this.state.set(this.known!.data);
      this.current.set('account');
    }
    this.moveIn();
  }

  private notLoaded() {
    if (this.known) {
      // Only looked for news. What is shown is still what the account had.
      if (!this.dirty && !this.clash) this.current.set('account');
      return;
    }
    const unsent = this.readUnsent();
    if (unsent) {
      // Good enough to go on with. Sending it finds out what the account has.
      this.known = unsent.base;
      this.state.set(unsent.data);
      this.dirty = true;
    }
    this.current.set(unsent ? 'waiting' : 'unreached');
    this.tryLater();
  }

  /** Takes the server's copy as the last confirmed one, if it is readable. */
  private take({ version, data }: Known): boolean {
    try {
      this.known = { version, data: data === null ? null : this.read(data) };
      return true;
    } catch {
      // A newer version of the site wrote it. Saving over it would lose it.
      clearTimeout(this.timer);
      this.current.set('unreached');
      return false;
    }
  }

  private read(data: unknown): T {
    return this.kind.read(data);
  }

  private edit(data: T): boolean {
    this.state.set(data);
    this.dirty = true;
    this.current.set('saving');
    return this.writeUnsent();
  }

  private sendIn(ms: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.retry(), ms);
  }

  private tryLater() {
    const last = RETRY_AFTER.length - 1;
    this.sendIn(RETRY_AFTER[Math.min(this.failures++, last)]);
  }

  private send(): Promise<void> {
    const { turn } = this;
    this.sending ??= this.deliver().finally(() => {
      if (turn === this.turn) this.sending = null;
    });
    return this.sending;
  }

  private async deliver() {
    clearTimeout(this.timer);
    const { turn, known } = this;
    const data = this.state();
    if (!this.dirty || this.clash || !known || data === null) return;
    if (same(data, known.data)) {
      this.confirmed();
      return;
    }
    this.passed.add(textOf(data));
    this.current.set('saving');
    let version: number;
    try {
      const save = { version: known.version, data };
      ({ version } = await this.api.put(this.userId!, this.kind.name, save));
    } catch (error) {
      if (turn === this.turn) this.notSaved(error);
      return;
    }
    if (turn !== this.turn) return;

    this.known = { version, data };
    this.passed.clear();
    this.failures = 0;
    if (same(this.state(), data)) {
      this.confirmed();
    } else {
      this.writeUnsent();
      this.sendIn(SEND_AFTER);
    }
  }

  private notSaved(error: unknown) {
    const { status, error: body } =
      error instanceof HttpErrorResponse ? error : { status: 0, error: null };
    if (status === 409) {
      const base = this.known!.data;
      if (this.take(body)) this.reconcile(base);
    } else if ([400, 413, 422].includes(status)) {
      this.current.set('refused');
    } else {
      this.current.set('waiting');
      this.tryLater();
    }
  }

  /** Brings unsent edits, made on `base`, together with the account's copy. */
  private reconcile(base: T | null) {
    const mine = this.state()!;
    const theirs = this.known!.data;
    if (same(mine, theirs)) {
      this.confirmed();
      return;
    }
    let data: T = mine;
    if (
      theirs !== null &&
      !same(theirs, base) &&
      !this.passed.has(textOf(theirs))
    ) {
      const merged = this.kind.merge(base, mine, theirs);
      if (merged.clashes.length > 0) {
        // The stored edit keeps its old base, so a reload asks again
        this.startClash({ moving: false, base }, merged.clashes);
        return;
      }
      data = merged.data;
    }
    this.edit(data);
    this.sendIn(0);
  }

  private confirmed() {
    this.dirty = false;
    this.failures = 0;
    this.current.set('account');
    // Another tab may have stored a newer edit, which this one hears of next
    const unsent = this.readUnsent();
    if (unsent && same(unsent.data, this.state()))
      remove(local, unsentKey(this.kind.name, this.userId!));
    if (this.dropBrowserCopy) remove(local, this.kind.browserKey);
    this.dropBrowserCopy = false;
    // Data to move had to wait if the account could not be loaded at first
    this.moveIn();
  }

  private startClash(clash: Clash<T>, names: string[]) {
    clearTimeout(this.timer);
    this.clash = clash;
    this.clashing.set(names);
    this.current.set('clash');
  }

  private endClash() {
    if (!this.clash) return;
    this.clash = null;
    this.clashing.set([]);
    this.current.set(this.dirty ? 'saving' : 'account');
    if (this.dirty) this.sendIn(0);
  }

  private writeUnsent(): boolean {
    const unsent: Unsent = { base: this.known!, data: this.state() };
    const key = unsentKey(this.kind.name, this.userId!);
    return writeText(local, key, JSON.stringify(unsent));
  }

  private readUnsent() {
    try {
      const key = unsentKey(this.kind.name, this.userId!);
      return this.parseUnsent(localStorage.getItem(key));
    } catch {
      return null;
    }
  }

  private parseUnsent(text: string | null) {
    try {
      const { base, data } = JSON.parse(text ?? '') as Unsent;
      const known: Confirmed<T> = {
        version: base.version,
        data: base.data === null ? null : this.read(base.data),
      };
      return { base: known, data: this.read(data) };
    } catch {
      return null;
    }
  }

  /* ------------------------- Moving to the account ------------------------- */

  /** Moves what the student did signed out in this browser to the account. */
  private moveIn() {
    if (this.clash) return;
    const { name, browserKey } = this.kind;
    const notMine = readJson(local, notMineKey(name));
    if (Array.isArray(notMine) && notMine.includes(this.userId)) return;
    const browser = this.readBrowser() ?? this.carried;
    this.carried = null;
    if (!browser || this.kind.isEmpty(browser)) return;

    const before = this.state();
    if (before === null || this.kind.isEmpty(before)) {
      this.finishMove({ browser, before, after: browser });
      return;
    }
    if (same(browser, before)) {
      remove(local, browserKey);
      return;
    }
    const { data, clashes } = this.kind.merge(null, browser, before);
    if (clashes.length > 0) {
      this.hasMoved.set(true);
      this.startClash({ moving: true, browser, before }, clashes);
    } else this.finishMove({ browser, before, after: data });
  }

  private finishMove(move: Move<T>) {
    this.move = move;
    this.hasMoved.set(true);
    // Session storage, so that a reload does not take the way back away
    writeText(
      session,
      movedKey(this.kind.name, this.userId!),
      JSON.stringify(move)
    );
    // The browser's copy goes as soon as another one is safe
    if (this.edit(move.after)) remove(local, this.kind.browserKey);
    else this.dropBrowserCopy = true;
    this.sendIn(0);
  }
}
