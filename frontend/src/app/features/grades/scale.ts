/** Few marks are lower, and those sit at the edge of the scale. */
export const SCALE_FROM = 40;

export const placeOf = (mark: number): string =>
  `${((Math.max(mark, SCALE_FROM) - SCALE_FROM) / (100 - SCALE_FROM)) * 100}%`;
