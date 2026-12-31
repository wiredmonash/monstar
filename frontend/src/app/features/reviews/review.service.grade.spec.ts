import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { IUpdateReview } from './review.schema';
import { ReviewService } from './review.service';

const review: IUpdateReview = {
  _id: 'r1',
  author: 'u1',
  title: 'Good unit',
  description: 'Saved text',
  semester: 'Second semester',
  year: 2025,
  overallRating: 4,
  relevancyRating: 4,
  facultyRating: 4,
  contentRating: 4,
};

describe('ReviewService grades', () => {
  const sent = (grade: IUpdateReview['grade']) => {
    TestBed.inject(ReviewService)
      .editReview({ ...review, grade })
      .subscribe();
    const { request } = TestBed.inject(HttpTestingController).expectOne((req) =>
      req.url.endsWith('/reviews/update/r1')
    );
    return request.body;
  };

  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    })
  );

  it('names the grade only when the edit changes it', () => {
    expect('grade' in sent(undefined)).toBeFalse();
    expect(sent(null).grade).toBeNull();
    expect(sent('HD').grade).toBe('HD');
  });
});
