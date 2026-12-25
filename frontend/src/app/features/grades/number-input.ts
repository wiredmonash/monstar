/**
 * The number typed into an input, held inside its min and max, and whole when
 * its step is 1. Null when it is
 * empty, or the fallback if there is one. Writes the number back, so the box
 * shows what was saved.
 */
export function readNumber(event: Event): number | null;
export function readNumber(event: Event, fallback: number): number;
export function readNumber(event: Event, fallback?: number): number | null {
  const input = event.target as HTMLInputElement;
  if (input.value === '' || Number.isNaN(input.valueAsNumber)) {
    input.value = String(fallback ?? '');
    return fallback ?? null;
  }
  const min = input.min === '' ? -Infinity : Number(input.min);
  const max = input.max === '' ? Infinity : Number(input.max);
  const typed =
    input.step === '1' ? Math.round(input.valueAsNumber) : input.valueAsNumber;
  const value = Math.min(max, Math.max(min, typed));
  input.value = String(value);
  return value;
}
