import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { UserService } from '@features/users/user.service';
import { BehaviorSubject } from 'rxjs';
import { RecordUnit } from './engine/grade-record.types';
import { ReviewedUnitsService } from './reviewed-units.service';

describe('ReviewedUnitsService', () => {
  const student = { _id: 'a', reviews: ['r1'], likedReviews: [''] };
  let currentUser$: BehaviorSubject<typeof student | null>;
  let units: RecordUnit[] | undefined;

  const http = () => TestBed.inject(HttpTestingController);
  const forReviews = ({ url }: { url: string }) =>
    url.endsWith('/reviews/user/a');
  const answer = (...codes: string[]) =>
    http()
      .expectOne(forReviews)
      .flush(
        codes.map((unitCode) => ({
          unit: { unitCode, name: 'A unit', creditPoints: 6 },
        }))
      );
  const visit = () =>
    TestBed.inject(ReviewedUnitsService).units$.subscribe(
      (now) => (units = now)
    );

  beforeEach(() => {
    currentUser$ = new BehaviorSubject<typeof student | null>(student);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: UserService, useValue: { currentUser$ } },
      ],
    });
  });

  it('lists a unit once, and without a mark', () => {
    visit();
    expect(units).toBeUndefined();
    answer('fit2004', 'fit2004');
    expect(units).toEqual([
      {
        id: 'FIT2004',
        code: 'FIT2004',
        name: 'A unit',
        level: 2,
        creditPoints: 6,
        tasks: [],
        mark: null,
        outcome: null,
        guess: null,
      },
    ]);
  });

  it('asks again only when the student has other reviews', () => {
    visit();
    answer('fit2004');
    currentUser$.next({ ...student, likedReviews: ['r9'] });
    visit();
    http().expectNone(forReviews);
    expect(units?.length).toBe(1);

    currentUser$.next({ ...student, reviews: ['r1', 'r2'] });
    expect(units).toBeUndefined();
    answer('fit2004', 'fit1008');
    expect(units?.length).toBe(2);

    currentUser$.next(null);
    expect(units).toEqual([]);
  });
});
