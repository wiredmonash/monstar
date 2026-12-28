import {
  booleanAttribute,
  Component,
  effect,
  ElementRef,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

let boxes = 0;

function onlyNumber(text: string): string {
  const [whole, ...decimals] = text
    .replaceAll(',', '.')
    .replace(/[^\d.]/g, '')
    .split('.');
  return decimals.length > 0 ? `${whole}.${decimals.join('')}` : whole;
}

function readNumber(
  text: string,
  { min, max, whole }: { min: number; max: number; whole: boolean }
): { value: number | null; slip: string | null } {
  const typed = text.trim() === '' ? NaN : Number(text);
  if (Number.isNaN(typed)) return { value: null, slip: null };
  const value = whole ? Math.round(typed) : typed;
  if (value > max) return { value: null, slip: `The maximum is ${max}` };
  if (value < min) return { value: null, slip: `The minimum is ${min}` };
  return { value, slip: null };
}

@Component({
  selector: 'app-number-box',
  standalone: true,
  template: `
    <input
      #box
      type="text"
      autocomplete="off"
      [inputMode]="whole() ? 'numeric' : 'decimal'"
      [placeholder]="placeholder()"
      [attr.aria-label]="label()"
      [attr.aria-invalid]="!!slip() || null"
      [attr.aria-describedby]="slip() ? id : null"
      (input)="type()"
      (change)="leave()"
      (focus)="entered = true; box.select()"
      (click)="entered && box.select(); entered = false"
    />
    @if (slip(); as message) {
      <small role="alert" [id]="id">{{ message }}</small>
    }
  `,
  styleUrl: './number-box.component.scss',
})
export class NumberBoxComponent {
  readonly value = input.required<number | null>();
  readonly label = input.required<string>();
  readonly min = input(0);
  readonly max = input(100);
  readonly whole = input(false, { transform: booleanAttribute });
  readonly required = input(false, { transform: booleanAttribute });
  readonly late = input(false, { transform: booleanAttribute });
  readonly lateBelow = input(0);
  readonly placeholder = input('');
  readonly changed = output<number | null>();

  protected readonly id = `number-box-${++boxes}`;
  protected readonly slip = signal<string | null>(null);
  protected entered = false;
  private kept: number | null = null;
  private readonly box =
    viewChild.required<ElementRef<HTMLInputElement>>('box');

  constructor() {
    effect(
      () => {
        const value = this.value();
        const box = this.box().nativeElement;
        const typed = this.read();
        untracked(() => {
          this.kept = value;
          if (typed.value === value) {
            this.slip.set(typed.slip);
          } else {
            box.value = String(value ?? '');
            this.slip.set(null);
          }
        });
      },
      { allowSignalWrites: true }
    );
  }

  typed(max: number): number | null {
    return this.read(max).value;
  }

  protected type() {
    this.dropLetters();
    const { value, slip } = this.read();
    this.slip.set(this.tooLittle() ? null : slip);
    if (this.late() || (value !== null && value < this.lateBelow())) return;
    this.save(value);
  }

  private dropLetters() {
    const box = this.box().nativeElement;
    const { value, selectionStart } = box;
    const number = onlyNumber(value);
    if (number === value) return;
    const cursor = selectionStart! - (value.length - number.length);
    box.value = number;
    box.setSelectionRange(cursor, cursor);
  }

  protected leave() {
    const { value, slip } = this.read();
    this.slip.set(slip);
    this.save(value);
    if (!slip) this.box().nativeElement.value = String(this.kept ?? '');
  }

  private save(value: number | null) {
    if (value === this.kept || (value === null && this.required())) return;
    this.kept = value;
    this.changed.emit(value);
  }

  private tooLittle() {
    return Number(this.box().nativeElement.value) < this.min();
  }

  private read(max = this.max()) {
    return readNumber(this.box().nativeElement.value, {
      min: this.min(),
      max,
      whole: this.whole(),
    });
  }
}
