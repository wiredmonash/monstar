const KEY = 'reviewedAt';

export const markReviewed = () => {
  try {
    localStorage.setItem(KEY, Date.now().toString());
  } catch {
    // Storage is full or blocked, which must not fail a review that is saved
  }
};

export const reviewedAt = () => Number(localStorage.getItem(KEY));
