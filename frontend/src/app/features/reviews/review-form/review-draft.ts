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

const ofUser = (userId: string) => `reviewDraft:${userId}:`;

export const draftKey = (userId: string, id: string) => ofUser(userId) + id;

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
    return;
  }
};

export const dropDraft = (key: string) => {
  try {
    localStorage.removeItem(key);
  } catch {
    return;
  }
};

export const dropDraftsOf = (userId: string) => {
  try {
    Object.keys(localStorage)
      .filter((key) => key.startsWith(ofUser(userId)))
      .forEach(dropDraft);
  } catch {
    return;
  }
};
