/** The scale all units share. Few marks are below it, and they sit at its edge. */
export const SCALE_FROM = 40;

/** Where a mark is on the scale, as a CSS length from its left. */
export const placeOf = (mark: number): string =>
  `${((Math.max(mark, SCALE_FROM) - SCALE_FROM) / (100 - SCALE_FROM)) * 100}%`;
