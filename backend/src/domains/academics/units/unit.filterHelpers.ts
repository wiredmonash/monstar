import type { QuerySelector } from 'mongoose';

import type { IUnitLean, UnitFilters } from './unit.types';

type Filter<T> = { [K in keyof T]?: T[K] | QuerySelector<T[K] | null> };

/**
 * Helper functions for unit filtering and query building
 */

/**
 * Builds a MongoDB query object based on filter parameters
 */
function buildFilterQuery({
  search = '',
  faculty,
  semesters,
  campuses,
  level,
  showReviewed = 'false',
  showUnreviewed = 'false',
  hideNoOfferings = 'false',
}: UnitFilters = {}) {
  const query: Filter<IUnitLean> & { $or?: Filter<IUnitLean>[] } = {};

  // Search filter (unit code or name), escaped so input matches as plain text
  if (search) {
    const pattern = String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    query.$or = [
      { unitCode: { $regex: pattern, $options: 'i' } },
      { name: { $regex: pattern, $options: 'i' } },
    ];
  }

  // A repeated query key arrives as an array and matches any of its values
  const anyOf = <T>(value: string | string[], map: (text: string) => T) =>
    Array.isArray(value) ? { $in: value.map(map) } : map(value);

  // Faculty filter
  if (faculty) query.school = anyOf(faculty, (f) => `Faculty of ${f}`);

  // Year level filter
  if (level) query.level = anyOf(level, Number);

  // Semester and campus must hold for the same offering
  const offering: Filter<IUnitLean['offerings'][number]> = {};
  if (semesters) offering.period = anyOf(semesters, String);
  if (campuses) offering.location = anyOf(campuses, String);
  if (semesters || campuses) query.offerings = { $elemMatch: offering };

  // Reviewed/Unreviewed filters
  if (showReviewed === 'true') {
    query.reviews = { $exists: true, $not: { $size: 0 } };
  }
  if (showUnreviewed === 'true') {
    query.reviews = { $exists: true, $size: 0 };
  }

  // Hide units with no offerings
  if (hideNoOfferings === 'true' && !query.offerings) {
    query.offerings = { $not: { $eq: null } };
  }

  return query;
}

export { buildFilterQuery };
