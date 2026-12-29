import { ELECTIVE } from './catalogue';
import { slotByKey } from './periods';
import { decodePlan, encodePlan } from './share';
import { SavedPlan } from './share.types';
import { known, randomFrom } from './testing';

const randomPlan = (seed: number): SavedPlan => {
  const random = randomFrom(seed);
  const codes = Array.from(
    { length: 30 },
    (_, i) => `${random.pick(['FIT', 'MAT', 'ATS'])}${1000 + i * 37}`
  );
  const take = (n: number) => codes.splice(0, random.below(n));
  const years = 1 + random.below(6);
  const key = () =>
    `${2027 + random.below(years)}${random.pick(['S1', 'S2', 'WS', 'FY'])}`;
  const keys = [...new Set([key(), key(), key(), key()])];
  return {
    startYear: 2027,
    years,
    midYear: random.chance(0.5),
    campuses: random.some(["King's College London", 'Suzhou (SEU)'], 0.5),
    limit: random.pick([12, 18, 24, 30]),
    total: random.pick([144, 144, 96, 192]),
    done: take(5),
    waiting: take(5),
    placements: keys.flatMap((slotKey) =>
      [...take(6), ...(random.chance(0.3) ? [ELECTIVE, ELECTIVE] : [])].map(
        (code) => {
          const slot = known(slotByKey(slotKey));
          return {
            code,
            slot,
            ...(random.chance(0.2) && { locked: true }),
            ...(random.chance(0.2) && { added: true }),
          };
        }
      )
    ),
    extraSlots: random.chance(0.5) ? ['2027WS'] : [],
  };
};

describe('shared plans', () => {
  it('come back as they were', () => {
    for (let seed = 0; seed < 300; seed++) {
      const plan = randomPlan(seed);
      expect(decodePlan(encodePlan(plan))).toEqual(plan);
    }
  });

  it('stay short', () => {
    const plan: SavedPlan = {
      startYear: 2027,
      years: 3,
      midYear: false,
      campuses: ['Clayton'],
      limit: 24,
      total: 144,
      done: [],
      waiting: [],
      placements: Array.from({ length: 24 }, (_, i) => ({
        code: `FIT${1000 + i}`,
        slot: known(slotByKey(`${2027 + (i >> 3)}${i % 2 ? 'S1' : 'S2'}`)),
      })),
      extraSlots: [],
    };
    expect(encodePlan(plan).length).toBeLessThan(220);
    expect(encodePlan(plan)).toMatch(/^[\w=&.!~*%'()-]+$/);
  });

  it('survive damage', () => {
    expect(decodePlan('')).toBeUndefined();
    expect(decodePlan('v=2&y=2027-3')).toBeUndefined();
    expect(decodePlan('v=1&y=2027-9')).toBeUndefined();
    const plan = known(
      decodePlan(
        'v=1&y=2027-1&l=999&t=-6&c=%E0%A4%A&2027S1=FIT1045.<b>.1046.FIT1045.1047&2031S1=FIT1001&2027QQ=FIT1002&x=hi'
      )
    );
    expect(plan.limit).toBe(24);
    expect(plan.total).toBe(144);
    expect(plan.placements.map(({ code }) => code)).toEqual([
      'FIT1045',
      'FIT1047',
    ]);
    expect(plan.extraSlots).toEqual([]);
  });

  it('stop at more units than a degree has', () => {
    const many = Array(4000).fill('*').join('.');
    const plan = known(decodePlan(`v=1&y=2027-1&2027S1=${many}&w=FIT1045`));
    expect(plan.placements.length).toBe(300);
    expect(plan.waiting).toEqual([]);
  });
});
