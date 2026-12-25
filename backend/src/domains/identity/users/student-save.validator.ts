import {
  Error400BadRequest,
  Error413PayloadTooLarge,
} from '@shared/errors/errors';

/** What a student can save to their account, and nothing else. */
export type SaveKind = 'grades' | 'plans';

/** Far above any real record, which is about 100 bytes an assessment. */
const MOST_BYTES = 80_000;

const OUTCOMES = [
  'NH',
  'WN',
  'CREDIT',
  'SFR',
  'NSR',
  'PGO',
  'NGO',
  'WDN',
  null,
];

/** `at` says where in the data the value is, for the error message. */
type Check<T> = (value: unknown, at: string) => T;

const number =
  (min: number, max: number): Check<number> =>
  (value, at) => {
    if (typeof value === 'number' && value >= min && value <= max) return value;
    throw new Error400BadRequest(
      `${at} must be a number from ${min} to ${max}`
    );
  };

const id: Check<number> = (value, at) => {
  if (!Number.isInteger(value))
    throw new Error400BadRequest(`${at} must be a whole number`);
  return number(0, 1e9)(value, at);
};

const orNull =
  <T>(check: Check<T>): Check<T | null> =>
  (value, at) =>
    value === null ? null : check(value, at);

const text =
  (min: number, max: number, allowed = /^/): Check<string> =>
  (value, at) => {
    if (
      typeof value === 'string' &&
      value.length >= min &&
      value.length <= max &&
      allowed.test(value)
    )
      return value;
    throw new Error400BadRequest(`${at} must be ${min} to ${max} characters`);
  };

const oneOf =
  <T>(values: T[]): Check<T> =>
  (value, at) => {
    if (values.includes(value as T)) return value as T;
    throw new Error400BadRequest(`${at} is not a known value`);
  };

const listOf =
  <T extends { id: number }>(max: number, check: Check<T>): Check<T[]> =>
  (value, at) => {
    if (!Array.isArray(value) || value.length > max)
      throw new Error400BadRequest(`${at} must be a list of at most ${max}`);
    const items = value.map((item, i) => check(item, `${at}[${i}]`));
    if (new Set(items.map((item) => item.id)).size < items.length)
      throw new Error400BadRequest(`${at} has the same id twice`);
    return items;
  };

/** Checks and copies the listed fields. Any other field is left behind. */
const object =
  <T extends object>(fields: { [K in keyof T]: Check<T[K]> }): Check<T> =>
  (value, at) => {
    if (typeof value !== 'object' || value === null || Array.isArray(value))
      throw new Error400BadRequest(`${at} must be an object`);
    const entries = Object.entries(fields) as [string, Check<unknown>][];
    return Object.fromEntries(
      entries.map(([name, check]) => [
        name,
        check((value as Record<string, unknown>)[name], `${at}.${name}`),
      ])
    ) as T;
  };

const task = object({
  id,
  name: text(0, 200),
  weight: number(0, 100),
  mark: orNull(number(0, 10_000)),
  outOf: number(0.01, 10_000),
  hurdle: orNull(number(0, 100)),
  guess: orNull(number(0, 100)),
});

const unit = object({
  id,
  code: text(0, 200),
  name: text(0, 200),
  level: orNull(number(0, 9)),
  creditPoints: orNull(number(0, 96)),
  tasks: listOf(50, task),
  mark: orNull(number(0, 100)),
  outcome: oneOf(OUTCOMES),
  guess: orNull(number(0, 100)),
});

const plan = object({
  id,
  name: text(1, 100),
  // The planner's own short format, which only the planner reads
  text: text(1, 4000, /^[\x20-\x7e]*$/),
});

const kinds: Record<SaveKind, Check<object>> = {
  grades: object({
    version: oneOf([1]),
    units: listOf(100, unit),
    targetWam: number(0, 100),
    laterUnits: number(0, 48),
    malaysia: oneOf([true, false]),
  }),
  plans: object({ active: id, plans: listOf(30, plan) }),
};

export const isSaveKind = (kind: string): kind is SaveKind =>
  Object.keys(kinds).includes(kind);

/** The data with only its known fields. Throws when it is not valid. */
export const checkSave = (kind: SaveKind, data: unknown): object => {
  const checked = kinds[kind](data, kind);
  if (Buffer.byteLength(JSON.stringify(checked)) > MOST_BYTES)
    throw new Error413PayloadTooLarge(`${kind} are too large to save`);
  return checked;
};
