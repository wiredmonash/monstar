import { Side } from './merge';

export type SaveName = 'grades' | 'planning';

/** T is plain JSON. */
export interface SaveKind<T> {
  name: SaveName;
  /** Throws when it is not readable. */
  read(raw: unknown): T;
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
  | 'signedOut'
  /** Signed in, but what they saved could not be loaded. */
  | 'unreached'
  | 'saving'
  | 'account'
  /** Signed in, and the last try failed. Kept in this browser until one works. */
  | 'waiting'
  /** Signed in, and the server will not take it, such as when it is too large. */
  | 'refused'
  | 'clash';

export const unsentKey = (name: SaveName, userId: string) =>
  `monstar.unsent.${name}.${userId}`;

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
export function readJson(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

export function writeText(key: string, text: string) {
  try {
    localStorage.setItem(key, text);
  } catch {
    // The edit is still sent, but a reload before that loses it
  }
}

export function remove(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Blocked, so there is nothing in it either
  }
}

export function keysOf(start: string): string[] {
  try {
    return Object.keys(localStorage).filter((key) => key.startsWith(start));
  } catch {
    return [];
  }
}
