import { Fraction } from './fraction';

const f = (value: number) => Fraction.of(value);

describe('Fraction', () => {
  it('stays exact where floating point does not', () => {
    expect(0.1 + 0.2 === 0.3).toBeFalse();
    expect(f(0.1).plus(f(0.2)).minus(f(0.3)).isZero()).toBeTrue();
    expect(f(1).over(f(3)).times(f(3)).minus(f(1)).isZero()).toBeTrue();
  });

  it('rounds halves up', () => {
    expect(f(79.5).round()).toBe(80);
    expect(f(79.499999).round()).toBe(79);
    expect(f(2).over(f(3)).round(3)).toBe(0.667);
  });

  it('rounds and lifts numbers below zero', () => {
    expect(f(-1.5).round()).toBe(-1);
    expect(f(-1.6).round()).toBe(-2);
    expect(f(-1.5).ceil()).toBe(-1);
  });

  it('never lifts a number that already fits', () => {
    expect(f(71.3).ceil(1)).toBe(71.3);
    expect(f(71.300001).ceil(1)).toBe(71.4);
  });

  it('compares and picks the largest', () => {
    expect(f(1).over(f(3)).atLeast(f(0.333333))).toBeTrue();
    expect(f(0.333333).atLeast(f(1).over(f(3)))).toBeFalse();
    expect(Fraction.max(f(2), f(9), f(4)).round()).toBe(9);
  });

  it('keeps the sign on the top when dividing by a number below zero', () => {
    expect(f(1).over(f(-4)).round(2)).toBe(-0.25);
  });
});
