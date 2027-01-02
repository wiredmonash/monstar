const withWideLettersTwice = (text: string) => text.replace(/[mw]/gi, '$&$&');

export const lettersIn = (text: string) => withWideLettersTwice(text).length;

export const longestWordIn = (text: string) =>
  Math.max(...text.split(/[\s-]+/).map(lettersIn));
