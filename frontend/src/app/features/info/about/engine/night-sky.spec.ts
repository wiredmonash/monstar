import { Contributor, Drawing, SkyShape } from '../about.types';
import { drawStars } from './night-sky';

const someone = (contributions: number): Contributor => ({
  login: 'someone',
  name: 'Someone',
  contributions,
});

const places = ({ dots, sparks }: Drawing) => [
  ...dots.flatMap((path) => path.match(/[-\d.]+ [-\d.]+(?=h)/g) ?? []),
  ...sparks.map(({ x, y }) => `${x.toFixed(2)} ${y.toFixed(2)}`),
];

describe('drawStars', () => {
  const skies: [SkyShape, number, number][] = [
    ['milky-way', 0, 1848],
    ['milky-way', 0, 3],
    ['galaxy', 1, 101],
    ['constellation', 1, 99],
    ['constellation', 2, 1],
  ];

  skies.forEach(([shape, rank, changes]) =>
    it(`draws one star for each of ${changes} changes as a ${shape}, and adds the next without moving them`, () => {
      const drawing = drawStars(someone(changes), rank);
      const stars = places(drawing);
      const withNext = new Set(places(drawStars(someone(changes + 1), rank)));

      expect(drawing.shape).toBe(shape);
      expect(stars.length).toBe(changes);
      expect(withNext.size).toBe(changes + 1);
      expect(stars.every((star) => withNext.has(star))).toBeTrue();
    })
  );

  it('connects all the stars of a constellation and of nothing else', () => {
    const lines = (contributions: number, rank: number) =>
      drawStars(someone(contributions), rank).lines.split('L').length - 1;

    expect(lines(53, 1)).toBe(52);
    expect(lines(1, 1)).toBe(0);
    expect(lines(359, 1)).toBe(0);
    expect(lines(53, 0)).toBe(0);
  });
});
