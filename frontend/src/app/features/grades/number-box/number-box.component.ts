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
import { readNumber } from '../read-number';

let boxes = 0;

/**
 * A box for a number. What the student types stays as typed: a number outside
 * the limits is not saved, and a message says so until it is put right.
 */
@Component({
  selector: 'app-number-box',
  standalone: true,
  template: `
    <input
      #box
      type="number"
      [min]="min()"
      [max]="max()"
      [step]="whole() ? 1 : 'any'"
      [inputMode]="whole() ? 'numeric' : 'decimal'"
      [placeholder]="placeholder()"
      [attr.aria-label]="label()"
      [attr.aria-invalid]="!!slip() || null"
      [attr.aria-describedby]="slip() ? id : null"
      (input)="type()"
      (change)="leave()"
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
  /** Emptying the box brings the old number back. */
  readonly required = input(false, { transform: booleanAttribute });
  /** Waits until the student leaves the box. */
  readonly late = input(false, { transform: booleanAttribute });
  readonly placeholder = input('');
  readonly changed = output<number | null>();

  protected readonly id = `number-box-${++boxes}`;
  protected readonly slip = signal<string | null>(null);
  private readonly box =
    viewChild.required<ElementRef<HTMLInputElement>>('box');

  constructor() {
    // The box is only written to when its number changed somewhere else, so
    // that nothing moves under the student's fingers
    effect(
      () => {
        const value = this.value();
        const box = this.box().nativeElement;
        const typed = this.read();
        untracked(() => {
          if (typed.value === value) {
            this.slip.set(typed.slip);
          } else if (value === null && this.slip() && typed.value !== null) {
            // The limit moved, and what was too much no longer is
            this.slip.set(null);
            this.changed.emit(typed.value);
          } else {
            box.value = String(value ?? '');
            this.slip.set(null);
          }
        });
      },
      { allowSignalWrites: true }
    );
  }

  protected type() {
    const { value, slip } = this.read();
    // On the way to a longer number, too little is no slip yet
    this.slip.set(this.tooLittle() ? null : slip);
    if (!this.late()) this.save(value);
  }

  protected leave() {
    const { value, slip } = this.read();
    this.slip.set(slip);
    this.save(value);
    if (slip) return;
    const shown = value ?? (this.required() ? this.value() : null);
    this.box().nativeElement.value = String(shown ?? '');
  }

  private save(value: number | null) {
    if (value === null && this.required()) return;
    if (value !== this.value()) this.changed.emit(value);
  }

  private tooLittle() {
    return this.box().nativeElement.valueAsNumber < this.min();
  }

  private read() {
    return readNumber(this.box().nativeElement.value, {
      min: this.min(),
      max: this.max(),
      whole: this.whole(),
    });
  }
}
