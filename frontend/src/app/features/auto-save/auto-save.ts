import { HttpErrorResponse } from '@angular/common/http';
import { computed, signal } from '@angular/core';
import {
  Known,
  Save,
  SaveApi,
  SaveKind,
  SaveName,
  SaveStatus,
  Side,
  Unsent,
} from './auto-save.types';
import { same } from './merge.helper';

const SEND_AFTER = 1000;
const SEND_FOR_OTHER_TAB_AFTER = 5000;
const RETRY_AFTER = [5_000, 15_000, 60_000, 300_000];
const LOOK_AGAIN_AFTER = 30_000;
const MOST_EDITS = 300;

const newEdit = () => crypto.randomUUID().slice(-12);

const allEdits = (mine: string[], theirs: string[] = []) => {
  const onlyMine = mine.filter((id) => !theirs.includes(id));
  return [...onlyMine, ...theirs].slice(0, MOST_EDITS);
};

export const unsentKey = (name: SaveName, userId: string) =>
  `monstar.unsent.${name}.${userId}`;

export function readUnsent(key: string): Unsent | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function writeText(key: string, text: string) {
  try {
    localStorage.setItem(key, text);
  } catch {
    return;
  }
}

export function remove(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    return;
  }
}

export class AutoSave<T> {
  private readonly state = signal<T | null>(null);
  readonly data = this.state.asReadonly();

  private readonly current = signal<SaveStatus>('checking');
  readonly status = this.current.asReadonly();
  readonly ready = computed(
    () =>
      !['checking', 'signedOut', 'deleted', 'unreached', 'clash'].includes(
        this.current()
      )
  );

  private readonly clashing = signal<string[]>([]);
  readonly clashes = this.clashing.asReadonly();

  private userId: string | null | undefined;
  private turn = 0;
  private known: Known<T> | null = null;
  private dirty = false;
  private sending: Promise<void> | null = null;
  private timer?: ReturnType<typeof setTimeout>;
  private failures = 0;
  private lookedAt = 0;
  private edits: string[] = [];
  private unanswered: Save<T> | null = null;
  private clash: { before: T | null; theirs: Known<T> } | null = null;

  constructor(
    private readonly kind: SaveKind<T>,
    private readonly api: SaveApi
  ) {}

  isFor<U>(kind: SaveKind<U>): this is AutoSave<U> {
    return Object.is(this.kind, kind);
  }

  set(data: T) {
    if (!this.ready()) return;
    this.failures = 0;
    this.edit(data, allEdits([newEdit()], this.edits));
    this.sendIn(SEND_AFTER);
  }

  settle(prefer: Side) {
    const mine = this.state();
    if (!this.clash || mine === null) return;
    const { before, theirs } = this.clash;
    if (theirs.data === null) return;
    const { data } = this.kind.merge(before, mine, theirs.data, prefer);
    this.endClash();
    this.known = theirs;
    this.unanswered = null;
    this.edit(data, allEdits([newEdit(), ...this.edits], theirs.edits));
    this.sendIn(0);
  }

  retry() {
    if (this.known) void this.send();
    else if (this.userId) void this.load();
  }

  switchTo(userId: string | null) {
    if (this.userId === userId) return;
    if (!userId) {
      this.end('signedOut');
      return;
    }
    this.reset();
    this.userId = userId;
    this.current.set('checking');
    void this.load();
  }

  end(status: 'signedOut' | 'deleted') {
    this.reset();
    this.userId = null;
    this.current.set(status);
  }

  async flush(): Promise<boolean> {
    if (!this.known) return !this.userId || !this.readUnsent();
    const { turn } = this;
    for (let tries = 0; tries < 3 && this.dirty; tries++) {
      await this.send();
      if (this.current() !== 'saving') break;
    }
    return turn === this.turn && !this.dirty;
  }

  forget(userId: string) {
    remove(unsentKey(this.kind.name, userId));
    if (this.userId === userId) {
      this.reset();
      this.current.set('checking');
    }
  }

  followTab({ key, oldValue, newValue }: StorageEvent) {
    if (!this.userId) return;
    if (key !== unsentKey(this.kind.name, this.userId)) return;

    if (newValue !== null) {
      const unsent = this.parseUnsent(newValue);
      if (!unsent || !this.known) return;
      const hasMine = unsent.edits.includes(this.edits[0]);
      const isBehind = unsent.base.version < this.known.version;
      const isOld =
        this.edits.includes(unsent.edits[0]) && (!hasMine || isBehind);
      if (isOld && this.dirty) this.writeUnsent();
      if (isOld || (this.dirty && !hasMine)) return;
      this.endClash();
      this.known = unsent.base;
      this.hold(unsent);
      this.current.set('saving');
      this.sendIn(SEND_FOR_OTHER_TAB_AFTER);
      return;
    }
    const sent = this.parseUnsent(oldValue);
    if (!this.dirty || sent?.edits.includes(this.edits[0])) void this.load();
    else this.writeUnsent();
  }

  wake() {
    if (!this.userId) return;
    if (!this.known || this.dirty) {
      if (this.current() !== 'refused') this.retry();
    } else if (Date.now() - this.lookedAt > LOOK_AGAIN_AFTER) void this.load();
  }

  sendNow() {
    if (this.dirty && this.current() === 'saving') void this.send();
  }

  private reset() {
    this.turn++;
    clearTimeout(this.timer);
    this.known = null;
    this.dirty = false;
    this.sending = null;
    this.failures = 0;
    this.unanswered = null;
    this.clash = null;
    this.clashing.set([]);
    this.state.set(null);
  }

  private async load() {
    const { turn, userId } = this;
    if (!userId) return;
    this.lookedAt = Date.now();
    if (!this.dirty) clearTimeout(this.timer);
    let answer: Known;
    try {
      answer = await this.api.get(userId, this.kind.name);
    } catch {
      if (turn === this.turn) this.notLoaded();
      return;
    }
    if (turn !== this.turn) return;

    if (this.dirty && !answer.edits?.includes(this.edits[0])) return;
    const unsent = this.known ? null : this.readUnsent();
    const known = this.known ?? unsent?.base;
    const isNew = !known || answer.version > known.version;
    const theirs = isNew ? this.understand(answer) : known;
    if (!theirs) return;
    this.failures = 0;
    if (unsent) {
      this.known = unsent.base;
      this.hold(unsent);
      this.reconcile(theirs);
    } else {
      this.adopt(theirs);
    }
  }

  private notLoaded() {
    if (this.known) {
      if (!this.dirty) this.current.set('account');
      return;
    }
    const unsent = this.readUnsent();
    if (unsent) {
      this.known = unsent.base;
      this.hold(unsent);
    }
    this.current.set(unsent ? 'waiting' : 'unreached');
    this.tryLater();
  }

  private understand(answer: Known): Known<T> | null {
    try {
      return this.readKnown(answer);
    } catch {
      clearTimeout(this.timer);
      this.current.set('unreached');
      return null;
    }
  }

  private read(data: unknown): T {
    return this.kind.read(data);
  }

  private readKnown({ version, data, edits }: Known): Known<T> {
    return { version, data: data === null ? null : this.read(data), edits };
  }

  private hold({ data, edits, unanswered }: Omit<Unsent<T>, 'base'>) {
    this.edits = edits;
    this.unanswered = unanswered;
    this.state.set(data);
    this.dirty = true;
  }

  private edit(data: T, edits: string[]) {
    this.hold({ data, edits, unanswered: this.unanswered });
    this.current.set('saving');
    this.writeUnsent();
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
    const { turn, userId, known } = this;
    const mine = this.state();
    if (!this.dirty || this.clash || !userId || !known || mine === null) return;
    if (!this.unanswered) {
      this.unanswered = { data: mine, edits: this.edits };
      this.writeUnsent();
    }
    this.current.set('saving');
    const { data, edits } = this.unanswered;
    let version: number;
    try {
      const save = { version: known.version, data, edits };
      ({ version } = await this.api.put(userId, this.kind.name, save));
    } catch (error) {
      if (turn === this.turn && this.dirty) this.notSaved(error, known);
      return;
    }
    if (turn !== this.turn) return;

    this.failures = 0;
    if (this.known?.version === known.version) {
      this.known = { version, data, edits };
      this.unanswered = null;
    }
    if (this.known?.edits?.includes(this.edits[0])) {
      this.confirmed();
    } else {
      this.writeUnsent();
      this.sendIn(SEND_AFTER);
    }
  }

  private notSaved(error: unknown, base: Known<T>) {
    const { status, error: body } =
      error instanceof HttpErrorResponse ? error : { status: 0, error: null };
    if (status === 409) {
      if (this.known?.version !== base.version) {
        this.sendIn(0);
        return;
      }
      const theirs = this.understand(body);
      if (theirs) this.reconcile(theirs);
    } else if ([400, 413, 422].includes(status)) {
      this.unanswered = null;
      this.current.set('refused');
    } else {
      this.current.set('waiting');
      this.tryLater();
    }
  }

  private adopt(known: Known<T>) {
    clearTimeout(this.timer);
    this.endClash();
    this.known = known;
    this.edits = known.edits ?? [];
    this.unanswered = null;
    this.state.set(known.data);
    this.confirmed();
  }

  private reconcile(theirs: Known<T>) {
    const { known } = this;
    const mine = this.state();
    if (mine === null || !known) return;
    if (theirs.edits?.includes(this.edits[0])) {
      this.adopt(theirs);
      return;
    }
    const before = this.lastInBoth(theirs, known);
    let data: T = mine;
    if (theirs.data !== null && !same(theirs.data, before)) {
      const merged = this.kind.merge(before, mine, theirs.data);
      if (merged.clashes.length > 0) {
        this.startClash(before, theirs, merged.clashes);
        return;
      }
      data = merged.data;
    }
    this.known = theirs;
    if (theirs.version !== known.version) this.unanswered = null;
    this.edit(data, allEdits(this.edits, theirs.edits));
    this.sendIn(0);
  }

  private lastInBoth({ data, edits }: Known<T>, known: Known<T>) {
    const { unanswered } = this;
    const seen = [...this.edits, ...(known.edits ?? [])];
    if (edits?.every((id) => seen.includes(id))) return data;
    const arrived = unanswered && edits?.includes(unanswered.edits[0]);
    return arrived ? unanswered.data : known.data;
  }

  private confirmed() {
    this.dirty = false;
    this.failures = 0;
    this.current.set('account');
    const unsent = this.readUnsent();
    if (this.userId && unsent && this.edits.includes(unsent.edits[0]))
      remove(unsentKey(this.kind.name, this.userId));
  }

  private startClash(before: T | null, theirs: Known<T>, names: string[]) {
    clearTimeout(this.timer);
    this.clash = { before, theirs };
    this.clashing.set(names);
    this.current.set('clash');
  }

  private endClash() {
    if (!this.clash) return;
    this.clash = null;
    this.clashing.set([]);
    this.current.set('saving');
  }

  private writeUnsent() {
    if (!this.userId || !this.known) return;
    const [last] = this.edits;
    const stored = this.readUnsent()?.edits ?? [];
    if (stored[0] !== last && stored.includes(last)) return;
    const unsent: Unsent = {
      base: this.known,
      data: this.state(),
      edits: this.edits,
      unanswered: this.unanswered,
    };
    const key = unsentKey(this.kind.name, this.userId);
    writeText(key, JSON.stringify(unsent));
  }

  private readUnsent() {
    if (!this.userId) return null;
    try {
      const key = unsentKey(this.kind.name, this.userId);
      return this.parseUnsent(localStorage.getItem(key));
    } catch {
      return null;
    }
  }

  private parseUnsent(text: string | null): Unsent<T> | null {
    try {
      const unsent: Unsent = JSON.parse(text ?? '');
      const { base, data, edits = [newEdit()], unanswered } = unsent;
      return {
        base: this.readKnown(base),
        data: this.read(data),
        edits,
        unanswered: unanswered && {
          data: this.read(unanswered.data),
          edits: unanswered.edits,
        },
      };
    } catch {
      return null;
    }
  }
}
