import { Error400BadRequest } from '@shared/errors/errors';

import type { IReview } from './review.types';

const isHalfStar = (n: number) => Number.isInteger(n * 2);

// The range of the ratings is in the schema
const RULES = {
  // Wider than the form, which offers this year and the ten before: this only
  // stops years that cannot be right. 2000 is a round number well before the
  // form's oldest year. Next year is allowed, because the new year starts in
  // Melbourne before it does on the server.
  year: {
    allows: (n: number) =>
      Number.isInteger(n) && n >= 2000 && n <= new Date().getFullYear() + 1,
    text: 'a whole number from 2000 to next year',
  },
  relevancyRating: { allows: isHalfStar, text: 'in half stars' },
  facultyRating: { allows: isHalfStar, text: 'in half stars' },
  contentRating: { allows: isHalfStar, text: 'in half stars' },
  // The form sends the average of the other three, rounded, such as 3.7
  overallRating: {
    allows: (n: number) => Number(n.toFixed(1)) === n,
    text: 'a number with at most one decimal',
  },
};

/**
 * Reject a year that cannot be right and a rating in steps that the review form
 * does not have. Not in the schema, because the edit form sends every field, and
 * an old review must stay editable when it holds such a number.
 */
export const checkNumbers = (
  data: Record<string, unknown>,
  stored?: Pick<IReview, keyof typeof RULES>
) => {
  for (const [field, { allows, text }] of Object.entries(RULES)) {
    const value = data[field];
    if (value == null) continue; // The schema reports a missing field

    // Mongoose would store the _id of an object, so an object never passes
    const number = typeof value === 'object' ? NaN : Number(value);
    if (number === stored?.[field as keyof typeof RULES]) continue;
    if (!allows(number))
      throw new Error400BadRequest(`The review ${field} must be ${text}`);
  }
};
