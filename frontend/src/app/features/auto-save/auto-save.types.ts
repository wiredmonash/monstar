import { Side } from './merge.helper';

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

export interface Known {
  version: number;
  data: unknown;
}

export interface Unsent {
  base: Known;
  data: unknown;
}

export interface SaveApi {
  get(userId: string, name: SaveName): Promise<Known>;
  put(userId: string, name: SaveName, save: Known): Promise<Known>;
}
