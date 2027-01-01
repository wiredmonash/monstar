import { TestBed } from '@angular/core/testing';
import { IBetterHandbookReview } from '@features/reviews/review.schema';
import { ReviewService } from '@features/reviews/review.service';
import { Observable, of, throwError } from 'rxjs';
import { BetterHandbookReviewsComponent } from './better-handbook-reviews.component';

describe('BetterHandbookReviewsComponent', () => {
  const review: IBetterHandbookReview = {
    id: 25,
    unitCode: 'FIT2004',
    title: 'Challenging but useful',
    text: 'Start the assignments early.\r\n\r\nGo to class.',
    yearCompleted: 2024,
    overallRating: 4,
    teachingRating: 3,
    contentRating: 5,
    difficultyRating: 5,
    workloadRating: 1,
    createdAt: '2025-04-22T03:12:45.123Z',
  };

  const show = (
    answer: Observable<IBetterHandbookReview[]>,
    onMonstar: string[] = []
  ) => {
    TestBed.configureTestingModule({
      imports: [BetterHandbookReviewsComponent],
      providers: [
        {
          provide: ReviewService,
          useValue: { getBetterHandbookReviews: () => answer },
        },
      ],
    });
    const fixture = TestBed.createComponent(BetterHandbookReviewsComponent);
    fixture.componentRef.setInput('unit', {
      unitCode: 'fit2004',
      reviews: onMonstar.map((description) => ({ description })),
    });
    fixture.detectChanges();
    return fixture;
  };

  const textOf = (element: Element | null) =>
    element?.textContent?.replace(/\s+/g, ' ').trim();

  it('shows the reviews of this unit, each with a link to it', () => {
    const page: HTMLElement = show(
      of([review, { ...review, id: 7, unitCode: 'FIT3171' }])
    ).nativeElement;

    expect(page.querySelectorAll('article').length).toBe(1);
    expect(textOf(page.querySelector('.written'))).toBe(
      'Completed 2024, written 22 Apr 2025'
    );
    expect(page.querySelectorAll('.bi-star-fill').length).toBe(4);
    expect(Array.from(page.querySelectorAll('dd'), textOf)).toEqual([
      '',
      '3 / 5',
      '5 / 5',
      'Very Hard',
      'Very Low',
    ]);
    expect(page.querySelector('a')!.href).toBe(
      'https://thebetterhandbook.com.au/universities/monash-university/units/FIT2004#review-25'
    );
  });

  it('leaves out a review that the student also wrote on MonSTAR', () => {
    const page: HTMLElement = show(
      of([review, { ...review, id: 26, text: 'Another one.' }]),
      ['Start the assignments early.\n\nGo to class. ']
    ).nativeElement;

    expect(textOf(page.querySelector('.text'))).toBe('Another one.');
    expect(page.querySelectorAll('article').length).toBe(1);
  });

  it('shows nothing when they cannot be loaded', () => {
    const page: HTMLElement = show(
      throwError(() => new Error('500'))
    ).nativeElement;

    expect(page.textContent).toBe('');
  });

  it('opens and closes one long review at a time', () => {
    const text = `${'word '.repeat(71)}end`;
    const fixture = show(of([1, 2].map((id) => ({ ...review, id, text }))));
    const page: HTMLElement = fixture.nativeElement;
    const button = page.querySelector('button')!;
    const lastWords = () =>
      Array.from(page.querySelectorAll('.text'), (p) =>
        textOf(p)?.split(' ').pop()
      );

    expect(lastWords()).toEqual(['word...', 'word...']);
    button.click();
    fixture.detectChanges();
    expect(lastWords()).toEqual(['end', 'word...']);
    expect(textOf(button)).toBe('Show less');
    button.click();
    fixture.detectChanges();
    expect(lastWords()).toEqual(['word...', 'word...']);
  });
});
