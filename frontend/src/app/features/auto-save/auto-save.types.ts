export type SaveName = 'grades' | 'timetable';

export type Side = 'mine' | 'theirs';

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
  | 'deleted'
  | 'unreached'
  | 'saving'
  | 'account'
  | 'waiting'
  | 'refused'
  | 'clash';

export interface Known<T = unknown> {
  version: number;
  data: T | null;
  edits?: string[];
}

export interface Save<T = unknown> {
  data: T;
  edits: string[];
}

export interface Unsent<T = unknown> extends Save<T> {
  base: Known<T>;
  unanswered: Save<T> | null;
}

export interface SaveApi {
  get(userId: string, name: SaveName): Promise<Known>;
  put(userId: string, name: SaveName, save: Known): Promise<Known>;
}

export interface ListMerge<T> {
  base: T[];
  mine: T[];
  theirs: T[];
  keyOf: (item: T) => string;
  contentOf?: (item: T) => unknown;
  prefer?: Side;
}
