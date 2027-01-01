import { Answers } from './review-form.types';

const ofUser = (userId: string) => `reviewDraft:${userId}:`;

export const draftKey = (userId: string, id: string) => ofUser(userId) + id;

export const readDraft = (
  key: string,
  original: Answers
): Partial<Answers> | null => {
  try {
    const before = new Map(Object.entries(original));
    const draft = Object.entries(
      JSON.parse(localStorage.getItem(key) ?? '{}')
    ).filter(
      ([name, answer]) =>
        typeof answer === typeof before.get(name) && answer !== before.get(name)
    );
    return draft.length ? Object.fromEntries(draft) : null;
  } catch {
    return null;
  }
};

export const storeDraft = (
  key: string,
  answers: Answers,
  original: Answers
) => {
  const before = new Map(Object.entries(original));
  const changed = Object.entries(answers).filter(
    ([name, answer]) => answer !== before.get(name)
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
