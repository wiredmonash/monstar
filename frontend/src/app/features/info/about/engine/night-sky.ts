import { Contributor, Drawing, SkyShape, Star } from '../about.types';

const DOT_STYLES = [0, 1, 2, 3, 4, 5];
const SEED_LIMIT = 2 ** 31 - 1;
const MIDDLE: Star = { x: 50, y: 50 };
const PICTURE_RADIUS = 14;
const ROOM_FOR: Record<SkyShape, number> = {
  'milky-way': 2000,
  galaxy: 400,
  constellation: 60,
};

type Random = () => number;

function randomFrom(login: string): Random {
  let seed = [...login].reduce(
    (sum, letter) => (sum * 31 + letter.charCodeAt(0)) % SEED_LIMIT,
    1
  );
  return () => {
    seed = (seed * 48271) % SEED_LIMIT;
    return seed / SEED_LIMIT;
  };
}

const aroundZero = (random: Random) => random() + random() + random() - 1.5;

const distance = (a: Star, b: Star) => Math.hypot(a.x - b.x, a.y - b.y);

const nearest = (star: Star, others: Star[]) =>
  others.reduce((best, other) =>
    distance(star, other) < distance(star, best) ? other : best
  );

const PLACE_NEXT: Record<SkyShape, (random: Random, stars: Star[]) => Star> = {
  'milky-way': (random) => {
    const along = random();
    const width = 8 + 12 * Math.sin(along * Math.PI);
    return {
      x: along * 100,
      y: 80 - along * 64 + aroundZero(random) * width * (0.4 + random()),
    };
  },
  galaxy: (random) => {
    const radius = PICTURE_RADIUS + random() * 34;
    const arm = random() < 0.5 ? 0 : Math.PI;
    const angle =
      random() < 0.15
        ? random() * 2 * Math.PI
        : arm + radius / 7.5 + aroundZero(random) * 0.4;
    return {
      x: 50 + radius * Math.cos(angle),
      y: 50 + radius * Math.sin(angle),
    };
  },
  constellation: (random, stars) => {
    const room = (spot: Star) =>
      Math.min(
        distance(spot, nearest(spot, stars)),
        distance(spot, MIDDLE) - PICTURE_RADIUS
      );
    return Array.from({ length: 6 }, () => ({
      x: 5 + random() * 90,
      y: 5 + random() * 90,
    })).reduce((best, spot) => (room(spot) > room(best) ? spot : best));
  },
};

const point = ({ x, y }: Star) => `${x.toFixed(2)} ${y.toFixed(2)}`;

function connect(stars: Star[]): string {
  const outwards = [...stars].sort(
    (a, b) => distance(a, MIDDLE) - distance(b, MIDDLE)
  );
  return outwards
    .slice(1)
    .map((star, i) => {
      const neighbour = nearest(star, outwards.slice(0, i + 1));
      return `M${point(star)}L${point(neighbour)}`;
    })
    .join('');
}

function shapeOf(contributions: number, rank: number): SkyShape {
  if (rank === 0) return 'milky-way';
  return contributions > ROOM_FOR.constellation ? 'galaxy' : 'constellation';
}

export function drawStars(
  { login, contributions }: Contributor,
  rank: number
): Drawing {
  const shape = shapeOf(contributions, rank);
  const random = randomFrom(login);
  const stars = [MIDDLE];
  while (stars.length < contributions) {
    stars.push(PLACE_NEXT[shape](random, stars));
  }

  const sparkEvery = shape === 'constellation' ? 5 : 50;
  const isSpark = (i: number) => i < ROOM_FOR[shape] && i % sparkEvery === 0;
  return {
    shape,
    lines: shape === 'constellation' ? connect(stars) : '',
    dots: DOT_STYLES.map((style) =>
      stars
        .filter((_, i) => !isSpark(i) && i % DOT_STYLES.length === style)
        .map((star) => `M${point(star)}h.01`)
        .join('')
    ),
    dotSize: Math.cbrt(ROOM_FOR[shape] / contributions),
    sparks: stars.filter((_, i) => isSpark(i)),
  };
}
