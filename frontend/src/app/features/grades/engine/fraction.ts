const gcd = (a: bigint, b: bigint): bigint => (b === 0n ? a : gcd(b, a % b));

/**
 * An exact number. Floating point can turn a total of 79.5 into
 * 79.49999999999999, which rounds to a D instead of an HD.
 */
export class Fraction {
  static readonly ZERO = Fraction.of(0);

  private constructor(
    private readonly top: bigint,
    private readonly bottom: bigint
  ) {}

  /** Reads a number as typed, to six decimal places. */
  static of(value: number): Fraction {
    return Fraction.reduced(BigInt(Math.round(value * 1e6)), 1_000_000n);
  }

  static sum(values: Fraction[]): Fraction {
    return values.reduce((total, value) => total.plus(value), Fraction.ZERO);
  }

  static max(...values: Fraction[]): Fraction {
    return values.reduce((a, b) => (a.atLeast(b) ? a : b));
  }

  private static reduced(top: bigint, bottom: bigint): Fraction {
    if (bottom < 0n) return Fraction.reduced(-top, -bottom);
    const divisor = gcd(top < 0n ? -top : top, bottom);
    return new Fraction(top / divisor, bottom / divisor);
  }

  plus(other: Fraction): Fraction {
    return Fraction.reduced(
      this.top * other.bottom + other.top * this.bottom,
      this.bottom * other.bottom
    );
  }

  minus(other: Fraction): Fraction {
    return this.plus(new Fraction(-other.top, other.bottom));
  }

  times(other: Fraction): Fraction {
    return Fraction.reduced(this.top * other.top, this.bottom * other.bottom);
  }

  /** The other number must not be zero. */
  over(other: Fraction): Fraction {
    return Fraction.reduced(this.top * other.bottom, this.bottom * other.top);
  }

  atLeast(other: Fraction): boolean {
    return this.top * other.bottom >= other.top * this.bottom;
  }

  isZero(): boolean {
    return this.top === 0n;
  }

  /** The nearest number with this many decimal places. Halves go up. */
  round(places = 0): number {
    return this.scaled(places, (top, bottom) => [
      2n * top + bottom,
      2n * bottom,
    ]);
  }

  /** The smallest number with this many decimal places that is not below this. */
  ceil(places = 0): number {
    return this.scaled(places, (top, bottom) => [top + bottom - 1n, bottom]);
  }

  private scaled(
    places: number,
    shift: (top: bigint, bottom: bigint) => [bigint, bigint]
  ): number {
    const scale = 10n ** BigInt(places);
    const [top, bottom] = shift(this.top * scale, this.bottom);
    // BigInt division drops the remainder, which is a floor only above zero
    const floor = top / bottom - (top < 0n && top % bottom !== 0n ? 1n : 0n);
    return Number(floor) / Number(scale);
  }
}
