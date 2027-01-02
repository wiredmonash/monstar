import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { UserService } from '@features/users/user.service';
import { BehaviorSubject } from 'rxjs';
import { UnitOverviewComponent } from './unit-overview.component';
import { UnitReviewHeaderComponent } from './unit-review-header/unit-review-header.component';

describe('UnitOverviewComponent ratings', () => {
  const params = (unitcode: string) => convertToParamMap({ unitcode });

  let fixture: ComponentFixture<UnitOverviewComponent>;
  let http: HttpTestingController;
  let paramMap: BehaviorSubject<ReturnType<typeof params>>;

  const page = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) =>
    page().querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();
  const shown = () => [
    text('.overall-rating h2'),
    text('.review-count'),
    text('.p-knob-text'),
    text('app-quick-rating h2'),
  ];
  const request = (path: string) =>
    http.expectOne(({ url }) => url.endsWith(path));
  const load = (unitCode: string, quickRatings?: number[]) => {
    request(`/units/${unitCode}`).flush({
      unitCode,
      name: 'Algorithms',
      avgOverallRating: 0,
      avgContentRating: 0,
      avgFacultyRating: 0,
      avgRelevancyRating: 0,
      reviews: [],
      offerings: [],
      quickRatings,
    });
    fixture.detectChanges();
  };

  beforeEach(() => {
    localStorage.clear();
    paramMap = new BehaviorSubject(params('fit2004'));
    TestBed.configureTestingModule({
      imports: [UnitOverviewComponent, NoopAnimationsModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(UserService).checkSession();
    request('/users/validate').flush({
      data: { _id: 'u1', email: 'abcd0001@student.monash.edu' },
    });
    fixture = TestBed.createComponent(UnitOverviewComponent);
    fixture.detectChanges();
  });

  it('counts a tap without loading the unit again, and keeps it while sorting', async () => {
    load('fit2004', [3]);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(shown()).toEqual([
      '3.0 out of 5',
      '1 rating',
      '–',
      'Done this unit?',
    ]);
    expect(page().textContent).toContain('No reviews for this unit');

    const scroll = spyOn(window, 'scrollTo');
    page()
      .querySelector('app-rating .stars')
      ?.dispatchEvent(new MouseEvent('click', { clientX: 10_000 }));
    request('/reviews/fit2004/quick-rating').flush({ quickRatings: [3, 5] });
    fixture.detectChanges();
    const after = ['4.0 out of 5', '2 ratings', '–', 'You gave it 5'];
    expect(shown()).toEqual(after);

    fixture.debugElement
      .query(By.directive(UnitReviewHeaderComponent))
      .componentInstance.sortBy.emit('recent');
    fixture.detectChanges();
    expect(shown()).toEqual(after);
    expect(scroll).not.toHaveBeenCalled();
  });

  it('starts over for the next unit, also while the last tap is being saved', () => {
    load('fit2004', [3]);
    page()
      .querySelector('app-rating .stars')
      ?.dispatchEvent(new MouseEvent('click', { clientX: 10_000 }));
    paramMap.next(params('fit1045'));
    load('fit1045');
    const unrated = ['0.0 out of 5', 'No reviews', '0.0', 'Done this unit?'];
    expect(shown()).toEqual(unrated);

    request('/reviews/fit2004/quick-rating').flush({ quickRatings: [3, 5] });
    fixture.detectChanges();
    expect(shown()).toEqual(unrated);
  });
});
