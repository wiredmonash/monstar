import { Component, input, model, signal } from '@angular/core';

@Component({
  selector: 'app-rating',
  standalone: true,
  templateUrl: './rating.component.html',
  styleUrl: './rating.component.scss',
})
export class RatingComponent {
  inputId = input.required<string>();
  rating = model(0);

  hovered = signal(0);

  starType(star: number) {
    const rating = this.hovered() || this.rating();
    if (rating >= star) return 'bi-star-fill';
    return rating >= star - 0.5 ? 'bi-star-half' : 'bi-star';
  }

  onClick(event: MouseEvent, stars: HTMLElement) {
    const rating = this.ratingAt(event, stars);
    this.hovered.set(0);
    this.rating.set(rating === this.rating() ? 0 : rating);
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
