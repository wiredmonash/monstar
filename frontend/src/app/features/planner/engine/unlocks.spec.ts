import { catalogueOf, rawUnit } from './testing';
import { unlocks } from './unlocks';

describe('unlocks', () => {
  it('separates units that open up from those that need more', () => {
    const catalogue = catalogueOf(
      rawUnit('AAA1001'),
      rawUnit('AAA1002'),
      rawUnit('AAA2001', { prerequisites: [{ need: 1, units: ['AAA1001'] }] }),
      rawUnit('AAA2002', {
        prerequisites: [{ need: 2, units: ['AAA1001', 'AAA1002'] }],
      }),
      rawUnit('AAA2003', { prerequisites: [{ need: 1, units: ['AAA1002'] }] }),
      rawUnit('AAA2004', {
        prerequisites: [{ need: 1, units: ['AAA1001'], loosened: true }],
      })
    );
    const codes = (planned: string[]) => {
      const { ready, partly } = unlocks('AAA1001', new Set(planned), catalogue);
      return [ready, partly].map((units) => units.map(({ code }) => code));
    };
    expect(codes([])).toEqual([['AAA2001'], ['AAA2002', 'AAA2004']]);
    expect(codes(['AAA1002'])).toEqual([['AAA2001', 'AAA2002'], ['AAA2004']]);
  });
});
