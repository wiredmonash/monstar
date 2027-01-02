import {
  Component,
  ElementRef,
  input,
  model,
  signal,
  viewChild,
} from '@angular/core';

@Component({
  selector: 'app-rating',
  standalone: true,
  templateUrl: './rating.component.html',
  styleUrl: './rating.component.scss',
})
export class RatingComponent {
  label = input.required<string>();
  hasText = input(true);
  rating = model(0);

  hovered = signal(0);
  private range = viewChild.required<ElementRef<HTMLElement>>('range');

  focus() {
    this.range().nativeElement.focus({ preventScroll: true });
  }

  starType(star: number) {
    const rating = this.hovered() || this.rating();
    if (rating >= star) return 'bi-star-fill';
    return rating >= star - 0.5 ? 'bi-star-half' : 'bi-star';
  }

  onClick(event: MouseEvent, stars: HTMLElement) {
    this.hovered.set(0);
    this.rating.set(this.ratingAt(event, stars));
  }

  onHover(event: PointerEvent, stars: HTMLElement) {
    if (event.pointerType === 'mouse')
      this.hovered.set(this.ratingAt(event, stars));
  }

  private ratingAt({ clientX }: MouseEvent, stars: HTMLElement) {
    const { left, width } = stars.getBoundingClientRect();
    const halves = Math.ceil(((clientX - left) / width) * 10);
    return Math.min(Math.max(halves, 1), 10) / 2;
  }
}
