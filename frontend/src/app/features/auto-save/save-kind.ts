import { Side } from './merge';

export type SaveName = 'grades' | 'planning';

export interface SaveKind<T> {
  name: SaveName;
  read(raw: unknown): T;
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
  | 'unreached'
  | 'saving'
  | 'account'
  | 'waiting'
  | 'refused'
  | 'clash';

export const unsentKey = (name: SaveName, userId: string) =>
  `monstar.unsent.${name}.${userId}`;

export interface Known {
  version: number;
  data: unknown;
}

export interface Unsent {
  base: Known;
  data: unknown;
}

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
