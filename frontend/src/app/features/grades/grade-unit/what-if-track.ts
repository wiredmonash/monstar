const COLOURS = ['n', 'p', 'c', 'd', 'hd'];

/**
 * A slider track painted with the grade each position gives. `starts` holds
 * where P, C, D and HD begin, in per cent; Infinity for one out of reach.
 */
export function whatIfTrack(starts: number[]): string {
  // The thumb's centre stops half a thumb short of each end
  const at = (percent: number) =>
    `calc(var(--thumb) / 2 + (100% - var(--thumb)) * ${Math.min(percent, 100) / 100})`;
  const stops = COLOURS.map((colour, i) => {
    const from = i === 0 ? '0%' : at(starts[i - 1]);
    const to = i < starts.length ? at(starts[i]) : '100%';
    return `var(--grade-${colour}) ${from} ${to}`;
  });
  return `linear-gradient(to right, ${stops.join(', ')})`;
}
