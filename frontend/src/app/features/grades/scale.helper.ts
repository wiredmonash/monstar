import { BANDS } from './engine/grade-math';

export const SCALE_FROM = 40;
const DOTS_APART = 4;

const onScale = (mark: number) => Math.max(mark, SCALE_FROM);

export const placeOf = (mark: number): string =>
  `${((onScale(mark) - SCALE_FROM) / (100 - SCALE_FROM)) * 100}%`;

export const SCALE_BANDS = BANDS.map(({ grade, from }, i) => {
  const to = i === 0 ? 100 : BANDS[i - 1].from;
  return { grade, from, middle: (onScale(from) + to) / 2 };
});

export const dotSize = (weight: number): number =>
  Math.min(26, Math.max(10, 17 * Math.sqrt(weight / 6)));

export function dotRows<T extends { mark: number }>(dots: T[]): T[][] {
  const rows: T[][] = [];
  for (const dot of [...dots].sort((a, b) => a.mark - b.mark)) {
    const free = rows.find(
      (row) => onScale(dot.mark) - onScale(row.at(-1)!.mark) >= DOTS_APART
    );
    if (free) free.push(dot);
    else rows.push([dot]);
  }
  return rows;
}
