const KEY = 'reviewedAt';

/** Remembers that this device just changed a review, and with it a rating. */
export const markReviewed = () =>
  localStorage.setItem(KEY, Date.now().toString());

/** When this device last changed a review, 0 if it never did. */
export const reviewedAt = () => Number(localStorage.getItem(KEY));
