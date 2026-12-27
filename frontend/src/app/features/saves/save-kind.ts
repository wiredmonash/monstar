import { Side } from './merge';

export type SaveName = 'grades' | 'plans';

/** T is plain JSON. */
export interface SaveKind<T> {
  name: SaveName;
  /** Local storage key for a student who is signed out. */
  browserKey: string;
  empty: T;
  /** Nothing worth moving to an account. */
  isEmpty(data: T): boolean;
  /** Throws when it is not readable. */
  read(raw: unknown): T;
  /** The readable parts of damaged browser data. Throws when there are none. */
  repair?(raw: unknown): T;
  /**
   * A null `base` means that they have nothing in common. `clashes` names what
   * the student has to pick a side for: those take `prefer`'s, or else mine.
   * Settings that clash take a side without being named.
   */
  merge(
    base: T | null,
    mine: T,
    theirs: T,
    prefer?: Side
  ): { data: T; clashes: string[] };
}

export type SaveStatus =
  | 'checking'
  /** Signed in, but what they saved could not be loaded. */
  | 'unreached'
  | 'browser'
  /** Signed out, and the browser refuses to save. */
  | 'blocked'
  | 'saving'
  | 'account'
  /** Signed in, and the last try failed. Kept in this browser until one works. */
  | 'waiting'
  /** Signed in, and the server will not take it, such as when it is too large. */
  | 'refused'
  | 'clash';

export const unsentKey = (name: SaveName, userId: string) =>
  `monstar.unsent.${name}.${userId}`;
export const movedKey = (name: SaveName, userId: string) =>
  `monstar.moved.${name}.${userId}`;
/** Local storage key for accounts that do not want this browser's data. */
export const notMineKey = (name: SaveName) => `monstar.notMine.${name}`;

/** A confirmed save: what the server has. */
export interface Known {
  version: number;
  data: unknown;
}

export interface Unsent {
  base: Known;
  data: unknown;
}

/** Storage can be blocked or full, so every use of it may fail. */
export function readJson(storage: () => Storage, key: string): unknown {
  try {
    return JSON.parse(storage().getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

export function writeText(storage: () => Storage, key: string, text: string) {
  try {
    storage().setItem(key, text);
    return true;
  } catch {
    return false;
  }
}

export function remove(storage: () => Storage, key: string) {
  try {
    storage().removeItem(key);
  } catch {
    // Blocked, so there is nothing in it either
  }
}

export function keysOf(storage: () => Storage, start: string): string[] {
  try {
    return Object.keys(storage()).filter((key) => key.startsWith(start));
  } catch {
    return [];
  }
}

/** Drops every way back but this account's: it holds what an account has. */
export function dropMoved(name: SaveName, userId: string | null) {
  const own = userId && movedKey(name, userId);
  for (const key of keysOf(session, movedKey(name, '')))
    if (key !== own) remove(session, key);
}

export const local = () => localStorage;
export const session = () => sessionStorage;
