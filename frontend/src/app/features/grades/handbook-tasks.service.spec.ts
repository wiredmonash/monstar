import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { IAssessment } from '@features/units/unit.schema';
import { HandbookTasks } from './engine/grade-record.types';
import { HandbookTasksService } from './handbook-tasks.service';

describe('HandbookTasksService', () => {
  let found: HandbookTasks | undefined;

  const ask = () => {
    found = undefined;
    TestBed.inject(HandbookTasksService)
      .tasksOf('FIT2014')
      .subscribe((tasks) => (found = tasks));
    return TestBed.inject(HttpTestingController).expectOne(({ url }) =>
      url.endsWith('/units/FIT2014')
    );
  };
  const assessment = (
    name: string,
    weight: number | null,
    hurdle: string | null = null
  ): IAssessment => ({ name, type: 'written', weight, hurdle });

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
  });

  it('turns the assessments of a unit into tasks without a mark', () => {
    ask().flush({
      handbookYear: 2027,
      assessments: [
        assessment('In-class tests', 45),
        assessment('Lab safety', null, 'competency'),
        assessment('Final exam', 55, 'threshold'),
      ],
    });
    const open = { marks: [null], outOf: 100, guess: null };
    expect(found).toEqual({
      handbookYear: 2027,
      tasks: [
        { ...open, id: 1, name: 'In-class tests', weight: 45, hurdle: null },
        { ...open, id: 2, name: 'Lab safety', weight: 0, hurdle: 0 },
        { ...open, id: 3, name: 'Final exam', weight: 55, hurdle: 0 },
      ],
    });
  });

  it('adds up weights that are not whole', () => {
    const weights = [33.3, 33.3, 33.4];
    ask().flush({
      assessments: weights.map((weight) => assessment('Essay', weight)),
    });
    expect(found?.tasks?.map(({ weight }) => weight)).toEqual(weights);
  });

  it('finds none when the weights do not add up to 100', () => {
    for (const weights of [[], [null], [40, 50], [60, 60]]) {
      ask().flush({
        handbookYear: 2027,
        assessments: weights.map((weight) => assessment('Essay', weight)),
      });
      expect(found).toEqual({});
    }
    ask().flush({ handbookYear: 2027 });
    expect(found).toEqual({});
  });

  it('finds none when the server fails or takes too long', fakeAsync(() => {
    ask().flush(null, { status: 404, statusText: 'Not Found' });
    expect(found).toEqual({});
    const request = ask();
    tick(2999);
    expect(found).toBeUndefined();
    tick(1);
    expect(found).toEqual({});
    expect(request.cancelled).toBeTrue();
  }));

  it('tells the server the code of the unit and nothing else', () => {
    const { request } = ask();
    expect(request.method).toBe('GET');
    expect(request.body).toBeNull();
    expect(request.params.toString()).toBe(
      'populateReviews=false&populateReviewsAuthor=false'
    );
  });
});
