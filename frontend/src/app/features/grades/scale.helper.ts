export const SCALE_FROM = 40;

export const placeOf = (mark: number): string =>
  `${((Math.max(mark, SCALE_FROM) - SCALE_FROM) / (100 - SCALE_FROM)) * 100}%`;
