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
    ['milky-way', 0, 11000],
    ['milky-way', 0, 3],
    ['galaxy', 1, 1000],
    ['galaxy', 1, 61],
    ['constellation', 1, 59],
    ['constellation', 2, 1],
  ];

  skies.forEach(([shape, rank, changes]) =>
    it(`draws one star for each of ${changes} changes as a ${shape}, and adds the next without moving them`, () => {
      const drawing = drawStars(someone(changes), rank);
      const stars = places(drawing);
      const withNext = places(drawStars(someone(changes + 1), rank));
      const spots = new Set(withNext);

      expect(drawing.shape).toBe(shape);
      expect(stars.length).toBe(changes);
      expect(withNext.length).toBe(changes + 1);
      expect(stars.every((star) => spots.has(star))).toBeTrue();
    })
  );

  it('makes the small stars finer when a sky fills up, and keeps the big ones', () => {
    const today = drawStars(someone(2000), 0);
    const later = drawStars(someone(11000), 0);

    expect(later.dotSize).toBeLessThan(today.dotSize);
    expect(later.sparks).toEqual(today.sparks);
  });

  it('puts one star behind the picture in the middle and the rest around it', () => {
    [53, 359].forEach((changes) => {
      const behindThePicture = places(drawStars(someone(changes), 1)).filter(
        (star) => {
          const [x, y] = star.split(' ').map(Number);
          return Math.hypot(x - 50, y - 50) < 14;
        }
      );

      expect(behindThePicture).toEqual(['50.00 50.00']);
    });
  });

  it('connects all the stars of a constellation and of nothing else', () => {
    const lines = (contributions: number, rank: number) =>
      drawStars(someone(contributions), rank).lines.split('L').length - 1;

    expect(lines(53, 1)).toBe(52);
    expect(lines(1, 1)).toBe(0);
    expect(lines(359, 1)).toBe(0);
    expect(lines(53, 0)).toBe(0);
  });
});
