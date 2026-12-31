import {
  booleanAttribute,
  Component,
  effect,
  ElementRef,
  inject,
  input,
  OnDestroy,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { GradesService } from '../grades.service';

const WAIT_FOR_MORE = 350;
const TOO_LOW_AFTER = 1000;
const SHOW_SLIP_FOR = 3000;

let boxes = 0;

function onlyNumber(text: string): string {
  const [whole, ...decimals] = text
    .replaceAll(',', '.')
    .replace(/[^\d.]/g, '')
    .split('.');
  return decimals.length > 0 ? `${whole}.${decimals.join('')}` : whole;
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
      (blur)="leave()"
      (keydown.enter)="slip() ? $event.stopPropagation() : leave()"
      (focus)="entered = true; box.select()"
      (mouseup)="keepSelection($event)"
      (click)="entered && box.select(); entered = false"
    />
    @if (slip(); as message) {
      <small role="alert" [id]="id">{{ message }}</small>
    }
  `,
  styleUrl: './number-box.component.scss',
  host: {
    '(document:visibilitychange)': 'isFull() && save()',
    '(window:pagehide)': 'save()',
    '(window:popstate)': 'save()',
  },
})
export class NumberBoxComponent implements OnDestroy {
  readonly value = input.required<number | null>();
  readonly label = input.required<string>();
  readonly min = input(0);
  readonly max = input(100);
  readonly maxNote = input('');
  readonly whole = input(false, { transform: booleanAttribute });
  readonly required = input(false, { transform: booleanAttribute });
  readonly late = input(false, { transform: booleanAttribute });
  readonly placeholder = input('');
  readonly changed = output<number | null>();

  private readonly store = inject(GradesService);
  protected readonly id = `number-box-${++boxes}`;
  protected readonly slip = signal<string | null>(null);
  protected entered = false;
  private kept: number | null = null;
  private text = '';
  private timer?: ReturnType<typeof setTimeout>;
  private readonly box =
    viewChild.required<ElementRef<HTMLInputElement>>('box');

  constructor() {
    effect(
      () => {
        const value = this.value();
        untracked(() => {
          if (value === this.kept) return;
          this.kept = value;
          this.showKept();
          this.clearSlip();
        });
      },
      { allowSignalWrites: true }
    );
  }

  ngOnDestroy() {
    clearTimeout(this.timer);
  }

  protected keepSelection(event: Event) {
    if (this.entered) event.preventDefault();
  }

  protected type() {
    const box = this.box().nativeElement;
    const { value, selectionStart } = box;
    const text = onlyNumber(value);
    const number = this.number(text);
    const tooHigh = number > this.max() && number !== this.kept;
    if (!tooHigh) this.text = text;
    if (this.text !== value) {
      const cursor =
        (selectionStart ?? value.length) - (value.length - this.text.length);
      box.value = this.text;
      box.setSelectionRange(cursor, cursor);
    }

    this.clearSlip();
    if (this.tooLow()) {
      this.timer = setTimeout(() => this.refuseLow(), TOO_LOW_AFTER);
    } else if (!this.late()) {
      if (this.isFull(text)) this.save();
      else this.timer = setTimeout(() => this.save(), WAIT_FOR_MORE);
    }
    if (tooHigh) this.refuse(this.maxNote() || `At most ${this.max()}`);
  }

  protected leave() {
    this.type();
    if (this.tooLow()) this.refuseLow();
    else this.save();
    this.showKept();
    this.store.save.sendNow();
  }

  protected isFull(text = this.text) {
    const number = this.number(text);
    return number === 0 || number * 10 > this.max() || text.includes('.');
  }

  private clearSlip() {
    clearTimeout(this.timer);
    this.slip.set(null);
  }

  private refuseLow() {
    this.refuse(`At least ${this.min()}`);
  }

  private refuse(slip: string) {
    clearTimeout(this.timer);
    this.slip.set(slip);
    this.timer = setTimeout(() => {
      if (!this.tooLow()) this.slip.set(null);
    }, SHOW_SLIP_FOR);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const shake = [0, -5, 5, -4, 4, 0].map((x) => `translateX(${x}px)`);
    this.box().nativeElement.animate({ transform: shake }, 300);
  }

  protected save() {
    if (this.tooLow()) return;
    const number = this.number();
    const value = Number.isNaN(number) ? null : number;
    if (value === this.kept || (value === null && this.required())) return;
    this.kept = value;
    this.changed.emit(value);
    if (this.isFull()) void this.store.save.flush();
  }

  private showKept() {
    this.text = String(this.kept ?? '');
    this.box().nativeElement.value = this.text;
  }

  private tooLow() {
    return this.number() < this.min();
  }

  private number(text = this.text) {
    const number = parseFloat(text);
    return this.whole() ? Math.round(number) : number;
  }
}
