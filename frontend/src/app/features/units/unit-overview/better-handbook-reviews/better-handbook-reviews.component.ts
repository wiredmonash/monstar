import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ReviewService } from '@features/reviews/review.service';
import { catchError, EMPTY } from 'rxjs';
import { IUnitDeeplyPopulated } from '../../unit.schema';

const withoutSpaces = (text: string) => text.replace(/\s/g, '');

@Component({
  selector: 'app-better-handbook-reviews',
  standalone: true,
  imports: [DatePipe],
  templateUrl: './better-handbook-reviews.component.html',
  styleUrl: './better-handbook-reviews.component.scss',
})
export class BetterHandbookReviewsComponent {
  readonly unit = input.required<IUnitDeeplyPopulated>();

  protected readonly difficulties = [
    'Very Easy',
    'Easy',
    'Medium',
    'Hard',
    'Very Hard',
  ];
  protected readonly workloads = [
    'Very Low',
    'Low',
    'Moderate',
    'High',
    'Very High',
  ];

  private readonly reviewsOfAllUnits = toSignal(
    inject(ReviewService)
      .getBetterHandbookReviews()
      .pipe(catchError(() => EMPTY)),
    { initialValue: [] }
  );

  protected readonly reviews = computed(() => {
    const { unitCode, reviews } = this.unit();
    const onMonstar = reviews.map((review) =>
      withoutSpaces(review.description)
    );
    return this.reviewsOfAllUnits().filter(
      (review) =>
        review.unitCode === unitCode.toUpperCase() &&
        !onMonstar.includes(withoutSpaces(review.text))
    );
  });

  protected readonly openIds = signal<number[]>([]);

  protected shorten(text: string) {
    return text.length > 350
      ? text.slice(0, 350).replace(/\s\S*$/, '...')
      : text;
  }

  protected toggle(id: number) {
    this.openIds.update((ids) =>
      ids.includes(id) ? ids.filter((open) => open !== id) : [...ids, id]
    );
  }
}
