import { readCatalogue } from './catalogue';
import { ICatalogueResponse } from './catalogue.schema';
import { slotByKey } from './periods';
import { Placement, Plan } from './rules.types';

type RawUnit = ICatalogueResponse['units'][number];

export const rawUnit = (
  code: string,
  more: Partial<RawUnit> = {}
): RawUnit => ({
  code,
  name: code,
  creditPoints: 6,
  offerings: {
    'First semester': ['Clayton'],
    'Second semester': ['Clayton'],
  },
  ...more,
});

export const catalogueOf = (...units: RawUnit[]) =>
  readCatalogue({ year: 2027, units });

export const known = <T>(value: T | undefined): T => {
  if (value === undefined) throw new Error('Not in the test data');
  return value;
};

export const place = (bySlot: Record<string, string>): Placement[] =>
  Object.entries(bySlot).flatMap(([key, codes]) =>
    codes.split(' ').map((code) => ({ code, slot: known(slotByKey(key)) }))
  );

export const planOf = (
  bySlot: Record<string, string>,
  more: Partial<Plan> = {}
): Plan => ({
  campuses: [],
  limit: 24,
  done: [],
  placements: place(bySlot),
  ...more,
});

export const randomFrom = (seed: number) => {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const below = (n: number) => Math.floor(next() * n);
  return {
    below,
    chance: (p: number) => next() < p,
    pick: <T>(items: readonly T[]) => items[below(items.length)],
    some: <T>(items: readonly T[], p: number) => items.filter(() => next() < p),
  };
};
