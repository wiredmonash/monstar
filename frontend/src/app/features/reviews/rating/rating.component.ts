import { Component, EventEmitter, Input, Output } from '@angular/core';

/**
 * Five stars to rate with, in half stars. A range input behind them takes the
 * keys and speaks to screen readers. Label it through `inputId`.
 */
@Component({
  selector: 'app-rating',
  standalone: true,
  templateUrl: './rating.component.html',
  styleUrl: './rating.component.scss',
})
export class RatingComponent {
  @Input({ required: true }) inputId!: string;
  @Input() rating = 0;
  @Output() ratingChange = new EventEmitter<number>();

  /** The rating under the mouse. */
  hovered = 0;

  starType(star: number) {
    const rating = this.hovered || this.rating;
    if (rating >= star) return 'bi-star-fill';
    return rating >= star - 0.5 ? 'bi-star-half' : 'bi-star';
  }

  /** The second click on the same rating takes it away. */
  onClick(event: MouseEvent) {
    const rating = this.ratingAt(event);
    this.hovered = 0;
    this.rate(rating === this.rating ? 0 : rating);
  }

  onHover(event: PointerEvent) {
    if (event.pointerType === 'mouse') this.hovered = this.ratingAt(event);
  }

  rate(rating: number) {
    this.rating = rating;
    this.ratingChange.emit(rating);
  }

  private ratingAt({ currentTarget, clientX }: MouseEvent) {
    const { left, width } = (currentTarget as Element).getBoundingClientRect();
    const halves = Math.ceil(((clientX - left) / width) * 10);
    return Math.min(Math.max(halves, 1), 10) / 2;
  }
}
