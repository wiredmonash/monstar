export interface NumberLimits {
  min: number;
  max: number;
  /** Round to a whole number, as Monash does with unit marks. */
  whole?: boolean;
}

/**
 * The number typed into a box. One outside the limits is no number yet: `slip`
 * says why, so the student can put right what they typed.
 */
export function readNumber(
  text: string,
  { min, max, whole }: NumberLimits
): { value: number | null; slip: string | null } {
  const typed = text.trim() === '' ? NaN : Number(text);
  if (Number.isNaN(typed)) return { value: null, slip: null };
  const value = whole ? Math.round(typed) : typed;
  if (value > max) return { value: null, slip: `The maximum is ${max}` };
  if (value < min) return { value: null, slip: `The minimum is ${min}` };
  return { value, slip: null };
}
