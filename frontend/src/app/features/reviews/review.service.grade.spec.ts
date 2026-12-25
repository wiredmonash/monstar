import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { IUpdateReview } from './review.schema';
import { ReviewService } from './review.service';

describe('ReviewService grades', () => {
  const sent = (grade: IUpdateReview['grade']) => {
    TestBed.inject(ReviewService)
      .editReview({ _id: 'r1', grade } as IUpdateReview)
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
