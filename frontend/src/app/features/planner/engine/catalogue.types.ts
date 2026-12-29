export interface Group {
  owner: string;
  need: number;
  codes: ReadonlySet<string>;
  prefixes: readonly string[];
  unclear: boolean;
  loosened: boolean;
}

export interface Unit {
  code: string;
  name: string;
  creditPoints: number;
  offerings: ReadonlyMap<string, readonly string[]>;
  prerequisites: readonly Group[];
  corequisites: readonly Group[];
  prohibitions: ReadonlySet<string>;
  cpRequired: number;
  permission: boolean;
  written: boolean;
  gone: boolean;
  rating?: number;
  reviews?: number;
}

export interface Catalogue {
  year: number;
  units: ReadonlyMap<string, Unit>;
  campuses: readonly string[];
}
