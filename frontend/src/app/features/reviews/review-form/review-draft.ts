/** What the form holds. The dropdowns work with text, so the year is text. */
export interface Answers {
  title: string;
  description: string;
  semester: string;
  year: string;
  /** Empty when there is none. */
  grade: string;
  contentRating: number;
  facultyRating: number;
  relevancyRating: number;
}

// Drafts stay in this browser. Storage can be blocked, full or edited by hand,
// and none of that may break the form

const ofUser = (userId: string) => `reviewDraft:${userId}:`;

/** One draft for each account and unit, or review when editing. */
export const draftKey = (userId: string, id: string) => ofUser(userId) + id;

/** The answers in the draft that differ from `original`, if there are any. */
export const readDraft = (key: string, original: Answers) => {
  try {
    const draft = Object.entries(
      JSON.parse(localStorage.getItem(key) ?? '{}')
    ).filter(([name, answer]) => {
      const before = original[name as keyof Answers];
      return typeof answer === typeof before && answer !== before;
    });
    return draft.length
      ? (Object.fromEntries(draft) as Partial<Answers>)
      : null;
  } catch {
    return null;
  }
};

/** Keeps only what differs, so that it cannot undo a newer edit elsewhere. */
export const storeDraft = (
  key: string,
  answers: Answers,
  original: Answers
) => {
  const changed = Object.entries(answers).filter(
    ([name, answer]) => answer !== original[name as keyof Answers]
  );
  if (!changed.length) return dropDraft(key);
  try {
    localStorage.setItem(key, JSON.stringify(Object.fromEntries(changed)));
  } catch {
    // No draft then
  }
};

export const dropDraft = (key: string) => {
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing was stored either
  }
};

/** For an account that is gone. */
export const dropDraftsOf = (userId: string) => {
  try {
    Object.keys(localStorage)
      .filter((key) => key.startsWith(ofUser(userId)))
      .forEach(dropDraft);
  } catch {
    // Nothing was stored either
  }
};
