import { Component, EventEmitter, Input, Output } from '@angular/core';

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

  hovered = 0;

  starType(star: number) {
    const rating = this.hovered || this.rating;
    if (rating >= star) return 'bi-star-fill';
    return rating >= star - 0.5 ? 'bi-star-half' : 'bi-star';
  }

  onClick(event: MouseEvent, stars: HTMLElement) {
    const rating = this.ratingAt(event, stars);
    this.hovered = 0;
    this.rate(rating === this.rating ? 0 : rating);
  }

  onHover(event: PointerEvent, stars: HTMLElement) {
    if (event.pointerType === 'mouse')
      this.hovered = this.ratingAt(event, stars);
  }

  rate(rating: number) {
    this.rating = rating;
    this.ratingChange.emit(rating);
  }

  private ratingAt({ clientX }: MouseEvent, stars: HTMLElement) {
    const { left, width } = stars.getBoundingClientRect();
    const halves = Math.ceil(((clientX - left) / width) * 10);
    return Math.min(Math.max(halves, 1), 10) / 2;
  }
}
