export type SaveName = 'grades' | 'planning';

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
  | 'unreached'
  | 'saving'
  | 'account'
  | 'waiting'
  | 'refused'
  | 'clash';

export interface Known<T = unknown> {
  version: number;
  data: T | null;
}

export interface Unsent {
  base: Known;
  data: unknown;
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
