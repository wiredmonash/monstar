import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';
import { ICreateReview, IUpdateReview } from './review.schema';
import { ReviewService } from './review.service';
import { reviewedAt } from './reviewed-at';

describe('ReviewService', () => {
  let service: ReviewService;
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.removeItem('reviewedAt');
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ReviewService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => localStorage.removeItem('reviewedAt'));

  const changes: Record<string, () => Observable<unknown>> = {
    posting: () => service.createReview('fit2004', {} as ICreateReview),
    editing: () => service.editReview({ _id: '1' } as IUpdateReview),
    deleting: () => service.deleteById('1'),
  };
  for (const [name, send] of Object.entries(changes))
    it(`remembers ${name} a review, also when its page closes first`, () => {
      const sent = send().subscribe();
      http.expectOne(() => true);
      expect(reviewedAt()).toBe(0);

      sent.unsubscribe();
      expect(reviewedAt()).toBeGreaterThan(0);
    });

  it('does not fail a saved review when storage is blocked', () => {
    spyOn(Storage.prototype, 'setItem').and.throwError('QuotaExceededError');
    let done = false;
    service.deleteById('1').subscribe({ complete: () => (done = true) });
    http.expectOne(({ url }) => url.endsWith('/delete/1')).flush({});
    expect(done).toBeTrue();
  });
});
