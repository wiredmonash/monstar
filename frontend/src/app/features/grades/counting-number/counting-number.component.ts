import {
  Component,
  effect,
  ElementRef,
  inject,
  input,
  NgZone,
  OnDestroy,
  OnInit,
  viewChild,
} from '@angular/core';

const DIGIT_WIDTH = 0.64;
const pen = document.createElement('canvas').getContext('2d');

@Component({
  selector: 'app-counting-number',
  standalone: true,
  template: `<span #run aria-hidden="true"></span><span>{{ value() }}</span>`,
  styleUrl: './counting-number.component.scss',
})
export class CountingNumberComponent implements OnInit, OnDestroy {
  readonly value = input.required<string | number | null>();
  readonly fromZero = input(false);

  private readonly run = viewChild.required<ElementRef<HTMLElement>>('run');
  private readonly zone = inject(NgZone);
  private shown?: string;
  private frame = 0;

  constructor() {
    effect(() => {
      const to = String(this.value());
      const from = this.shown ?? to;
      this.shown = to;
      if (from !== to) this.count(from, to);
    });
  }

  ngOnInit() {
    if (this.fromZero()) this.shown = String(this.value()).replace(/\d/g, '0');
  }

  ngOnDestroy() {
    cancelAnimationFrame(this.frame);
  }

  private count(from: string, to: string) {
    const run = this.run().nativeElement;
    cancelAnimationFrame(this.frame);
    run.replaceChildren();
    const style = getComputedStyle(run);
    const time = 1000 * parseFloat(style.getPropertyValue('--t'));
    const start = parseFloat(from);
    const way = parseFloat(to) - start;
    if (!time || !way || !pen) return;

    pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const spacing = parseFloat(style.letterSpacing) || 0;
    const widthOf = (char: string) => pen.measureText(char).width + spacing;
    const columns = (text: string) => {
      const [number] = text.split(/[^\d.]/);
      const point = number.split('.')[0].length;
      return new Map(
        Array.from(number, (char, i) => [
          i - point,
          { char, width: widthOf(char) },
        ])
      );
    };
    const before = columns(from);
    const after = columns(to);
    const unit = to.replace(/^[\d.]+/, '');
    const decimals = to.match(/\.(\d+)/)?.[1].length ?? 0;
    const digitWidth = DIGIT_WIDTH * parseFloat(style.fontSize) + spacing;
    run.style.left = `${-spacing / 2}px`;
    const cell = (char: string, width: number) => {
      const box = document.createElement('i');
      box.dataset['char'] = char;
      box.style.width = `${width}px`;
      return box;
    };
    const began = performance.now();

    const draw = (now: number) => {
      const passed = Math.min(1, Math.max(0, now - began) / time);
      const eased = 1 - (1 - passed) ** 3;
      const room = digitWidth * Math.min(1, 5 * passed, 5 * (1 - passed));
      const number = (start + way * eased).toFixed(decimals);
      const point = number.split('.')[0].length;
      let runs = false;
      const digits = Array.from(number, (char, i) => {
        const old = before.get(i - point);
        const next = after.get(i - point);
        runs ||= old?.char !== next?.char;
        const width =
          (old?.width ?? 0) * (1 - eased) + (next?.width ?? 0) * eased;
        return cell(char, runs && char !== '.' ? Math.max(width, room) : width);
      });
      const units = Array.from(unit, (char) => cell(char, widthOf(char)));
      this.shown = number + unit;
      run.replaceChildren(...(passed < 1 ? [...digits, ...units] : []));
      if (passed < 1) this.frame = requestAnimationFrame(draw);
    };
    this.zone.runOutsideAngular(() => draw(began));
  }
}
