import { HttpErrorResponse } from '@angular/common/http';
import { computed, signal } from '@angular/core';
import {
  Known,
  SaveApi,
  SaveKind,
  SaveName,
  SaveStatus,
  Side,
  Unsent,
} from './auto-save.types';
import { same, textOf } from './merge.helper';

const SEND_AFTER = 1000;
const SEND_FOR_OTHER_TAB_AFTER = 5000;
const RETRY_AFTER = [5_000, 15_000, 60_000, 300_000];
const LOOK_AGAIN_AFTER = 30_000;

interface Confirmed<T> {
  version: number;
  data: T | null;
}

const becomes = (version: number, data: unknown) =>
  `${version + 1}:${textOf(data)}`;

export const unsentKey = (name: SaveName, userId: string) =>
  `monstar.unsent.${name}.${userId}`;

export function readJson(key: string): unknown {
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

function keysOf(start: string): string[] {
  try {
    return Object.keys(localStorage).filter((key) => key.startsWith(start));
  } catch {
    return [];
  }
}

export class AutoSave<T> {
  private readonly state = signal<T | null>(null);
  readonly data = this.state.asReadonly();

  private readonly current = signal<SaveStatus>('checking');
  readonly status = this.current.asReadonly();
  readonly ready = computed(
    () =>
      !['checking', 'signedOut', 'unreached', 'clash'].includes(this.current())
  );

  private readonly clashing = signal<string[]>([]);
  readonly clashes = this.clashing.asReadonly();

  private readonly leftUnsent = signal(false);
  readonly signInToSave = this.leftUnsent.asReadonly();

  private userId: string | null | undefined;
  private turn = 0;
  private known: Confirmed<T> | null = null;
  private dirty = false;
  private sending: Promise<void> | null = null;
  private timer?: ReturnType<typeof setTimeout>;
  private failures = 0;
  private lookedAt = 0;
  private readonly unheard = new Set<string>();
  private clash: { base: T | null } | null = null;

  constructor(
    private readonly kind: SaveKind<T>,
    private readonly api: SaveApi
  ) {}

  set(data: T) {
    if (!this.ready()) return;
    this.edit(data);
    this.sendIn(SEND_AFTER);
  }

  settle(prefer: Side) {
    const clash = this.clash;
    if (!clash || !this.known) return;
    this.endClash();
    const mine = this.state()!;
    const theirs = this.known.data!;
    this.edit(this.kind.merge(clash.base, mine, theirs, prefer).data);
    this.sendIn(0);
  }

  retry() {
    if (this.known) void this.send();
    else if (this.userId) void this.load();
  }

  switchTo(userId: string | null) {
    if (this.userId === userId) return;
    this.reset();
    this.userId = userId;
    this.leftUnsent.set(false);
    if (!userId) {
      this.current.set('signedOut');
      this.lookForUnsent();
      return;
    }
    this.current.set('checking');
    void this.load();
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
    } else if (this.userId === null) this.lookForUnsent();
  }

  followTab({ key, oldValue, newValue }: StorageEvent) {
    if (this.userId === null) this.lookForUnsent();
    if (!this.userId || !this.known) return;
    if (key !== unsentKey(this.kind.name, this.userId)) return;

    if (newValue !== null) {
      const unsent = this.readUnsent();
      if (!unsent) return;
      this.endClash();
      const { base, data } = unsent;
      if (base.version > this.known.version) this.unheard.clear();
      this.unheard.add(becomes(base.version, data));
      this.state.set(data);
      this.dirty = true;
      this.current.set('saving');
      if (base.version < this.known.version) {
        this.reconcile(base.data);
        return;
      }
      this.known = base;
      this.sendIn(SEND_FOR_OTHER_TAB_AFTER);
      return;
    }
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

  wake() {
    if (!this.userId) return;
    if (!this.known || this.dirty) {
      if (this.current() !== 'refused') this.retry();
    } else if (Date.now() - this.lookedAt > LOOK_AGAIN_AFTER) void this.load();
  }

  sendNow() {
    if (this.dirty && this.current() === 'saving') void this.send();
  }

  private lookForUnsent() {
    const start = unsentKey(this.kind.name, '');
    this.leftUnsent.set(keysOf(start).length > 0);
  }

  private reset() {
    this.turn++;
    clearTimeout(this.timer);
    this.known = null;
    this.dirty = false;
    this.sending = null;
    this.failures = 0;
    this.unheard.clear();
    this.clash = null;
    this.clashing.set([]);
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
      if (this.dirty) return;
      if (answer.version > this.known.version && !this.take(answer)) return;
      this.unheard.clear();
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
  }

  private notLoaded() {
    if (this.known) {
      if (!this.dirty) this.current.set('account');
      return;
    }
    const unsent = this.readUnsent();
    if (unsent) {
      this.known = unsent.base;
      this.state.set(unsent.data);
      this.dirty = true;
    }
    this.current.set(unsent ? 'waiting' : 'unreached');
    this.tryLater();
  }

  private take({ version, data }: Known): boolean {
    try {
      this.known = { version, data: data === null ? null : this.read(data) };
      return true;
    } catch {
      clearTimeout(this.timer);
      this.current.set('unreached');
      return false;
    }
  }

  private read(data: unknown): T {
    return this.kind.read(data);
  }

  private edit(data: T) {
    this.state.set(data);
    this.dirty = true;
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
    const { turn, known } = this;
    const data = this.state();
    if (!this.dirty || this.clash || !known || data === null) return;
    if (same(data, known.data) && this.unheard.size === 0) {
      this.confirmed();
      return;
    }
    this.unheard.add(becomes(known.version, data));
    this.current.set('saving');
    let version: number;
    try {
      const save = { version: known.version, data };
      ({ version } = await this.api.put(this.userId!, this.kind.name, save));
    } catch (error) {
      if (turn === this.turn && this.dirty) this.notSaved(error);
      return;
    }
    if (turn !== this.turn) return;

    this.known = { version, data };
    this.unheard.clear();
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

  private reconcile(base: T | null) {
    const mine = this.state()!;
    const { version, data: theirs } = this.known!;
    if (same(mine, theirs)) {
      this.unheard.clear();
      this.confirmed();
      return;
    }
    let data: T = mine;
    if (
      theirs !== null &&
      !same(theirs, base) &&
      !this.unheard.has(becomes(version - 1, theirs))
    ) {
      const merged = this.kind.merge(base, mine, theirs);
      if (merged.clashes.length > 0) {
        this.startClash(base, merged.clashes);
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
    const unsent = this.readUnsent();
    if (unsent && same(unsent.data, this.state()))
      remove(unsentKey(this.kind.name, this.userId!));
  }

  private startClash(base: T | null, names: string[]) {
    clearTimeout(this.timer);
    this.clash = { base };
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
    const unsent: Unsent = { base: this.known!, data: this.state() };
    const key = unsentKey(this.kind.name, this.userId!);
    writeText(key, JSON.stringify(unsent));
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
}
