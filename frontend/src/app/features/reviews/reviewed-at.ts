const KEY = 'reviewedAt';

/** Remembers that this device just changed a review, and with it a rating. */
export const markReviewed = () => {
  try {
    localStorage.setItem(KEY, Date.now().toString());
  } catch {
    // Storage is full or blocked, which must not fail a review that is saved
  }
};

/** When this device last changed a review, 0 if it never did. */
export const reviewedAt = () => Number(localStorage.getItem(KEY));
