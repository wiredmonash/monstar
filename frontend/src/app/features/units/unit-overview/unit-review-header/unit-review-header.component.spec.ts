import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { ReviewService } from '@features/reviews/review.service';
import { UserService } from '@features/users/user.service';
import { MessageService } from 'primeng/api';
import { BehaviorSubject, of } from 'rxjs';
import { GetUnitService } from '../../get-unit.service';
import { IUnitDeeplyPopulated } from '../../unit.schema';
import { UnitReviewHeaderComponent } from './unit-review-header.component';

const YEAR = new Date().getFullYear();

describe('UnitReviewHeaderComponent', () => {
  let fixture: ComponentFixture<UnitReviewHeaderComponent>;
  let user$: BehaviorSubject<{ _id: string; email: string } | null>;
  let sorts: string[];

  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const openSortList = async () => {
    fixture.nativeElement
      .querySelector('app-dropdown[label="Sort reviews"] button')
      .click();
    await settle();
  };

  const options = () =>
    Array.from(document.querySelectorAll<HTMLElement>('[role="option"]'));

  const selected = () =>
    options()
      .filter((o) => o.getAttribute('aria-selected') === 'true')
      .map((o) => o.textContent?.trim());

  const pick = async (name: string) => {
    options()
      .find((o) => o.textContent?.trim() === name)!
      .click();
    await settle();
  };

  beforeEach(async () => {
    user$ = new BehaviorSubject<{ _id: string; email: string } | null>(null);
    TestBed.configureTestingModule({
      imports: [UnitReviewHeaderComponent, NoopAnimationsModule],
      providers: [
        provideRouter([]),
        {
          provide: UserService,
          useValue: {
            currentUser$: user$,
            sessionAnswered$: of(true),
            confirmedAccount$: of(null),
          },
        },
        { provide: ReviewService, useValue: {} },
        MessageService,
        { provide: GetUnitService, useValue: { hasMapData: () => of(true) } },
      ],
    });
    fixture = TestBed.createComponent(UnitReviewHeaderComponent);
    fixture.componentRef.setInput('unit', {
      unitCode: 'fit1045',
      name: 'Introduction to programming',
      avgOverallRating: 4,
      avgContentRating: 4,
      avgFacultyRating: 4,
      avgRelevancyRating: 4,
      reviews: [],
    } as unknown as IUnitDeeplyPopulated);
    sorts = [];
    fixture.componentInstance.sortBy.subscribe((sort) => sorts.push(sort));
    await settle();
  });

  it('lets a visitor open the review form, which returns here', () => {
    const navigate = spyOn(TestBed.inject(Router), 'navigate');
    Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('button'))
      .find((button) => button.textContent?.trim() === 'Review')
      ?.click();

    expect(navigate).toHaveBeenCalledOnceWith(['/unit', 'fit1045', 'review'], {
      state: { back: true },
    });
  });

  it('opens on the order the page starts in', async () => {
    await openSortList();

    expect(selected()).toEqual(['Most Likes']);
  });

  it('sorts by the picked option and shows it next time', async () => {
    await openSortList();
    await pick('Recent');
    expect(sorts).toEqual(['recent']);

    await openSortList();
    expect(selected()).toEqual(['Recent']);
  });

  it('links to the handbook and names every rating', () => {
    const page: HTMLElement = fixture.nativeElement;

    expect(page.querySelector('h1 a')?.getAttribute('href')).toBe(
      'https://handbook.monash.edu/current/units/fit1045'
    );
    expect(
      Array.from(page.querySelectorAll('[role="slider"]'), (knob) =>
        knob.getAttribute('aria-label')
      )
    ).toEqual(['Enjoyment', 'Simplicity', 'Usefulness']);
  });

  it('counts reviews on The Better Handbook, which have no details', async () => {
    const page: HTMLElement = fixture.nativeElement;
    const show = async (reviews: object[], average: number) => {
      fixture.componentRef.setInput('unit', {
        unitCode: 'law2101',
        name: 'Contract A',
        avgOverallRating: average,
        avgContentRating: average,
        avgFacultyRating: average,
        avgRelevancyRating: average,
        betterHandbookRatings: [4],
        reviews,
      });
      await settle();
      return [
        '.overall-rating h2',
        '.review-count',
        '.detailed-ratings .rating-section:first-child .p-knob-text',
      ].map((part) => page.querySelector(part)?.textContent?.trim());
    };

    expect(await show([], 0)).toEqual(['4.0 out of 5', '1 review', '–']);
    expect(await show([{}], 3)).toEqual(['3.5 out of 5', '2 reviews', '3.0']);
  });

  it('has a ribbon instead of ratings while a unit is new', async () => {
    const page: HTMLElement = fixture.nativeElement;
    const show = async (reviews: object[], period: string) => {
      fixture.componentRef.setInput('unit', {
        unitCode: 'law4575',
        name: 'Outer space law',
        avgOverallRating: 0,
        avgContentRating: 0,
        avgFacultyRating: 0,
        avgRelevancyRating: 0,
        newIn: YEAR,
        offerings: [{ location: 'Clayton', period }],
        reviews,
      });
      await settle();
      return [
        page.querySelector('.ribbon')?.textContent?.trim(),
        page.querySelectorAll('.overall-rating, .detailed-ratings').length,
      ];
    };

    expect(await show([], 'Second semester')).toEqual(['New in semester 2', 0]);
    expect(await show([], 'Winter semester')).toEqual([`New in ${YEAR}`, 0]);
    expect(await show([{}], 'Second semester')).toEqual([undefined, 2]);
  });

  it('links a unit with the one before or after it', async () => {
    const page: HTMLElement = fixture.nativeElement;
    const show = async (changes: object) => {
      fixture.componentRef.setInput('unit', {
        unitCode: 'fit3234',
        name: 'Data structures and algorithms 2',
        avgOverallRating: 4,
        avgContentRating: 4,
        avgFacultyRating: 4,
        avgRelevancyRating: 4,
        reviews: [{}],
        ...changes,
      });
      await settle();
      return Array.from(page.querySelectorAll('.unit-status'), (line) =>
        line.textContent?.replace(/\s+/g, ' ').trim()
      );
    };
    const from = ['fit1008', 'fit1054', 'fit2085'];
    const tookOver = { year: 2027, from };

    expect(await show({ tookOver })).toEqual([
      'Took over from FIT1008, FIT1054 and FIT2085',
    ]);
    expect(
      Array.from(page.querySelectorAll('.unit-status a'), (link) =>
        link.getAttribute('href')
      )
    ).toEqual(['/unit/fit1008', '/unit/fit1054', '/unit/fit2085']);

    const gone = { tookOver, discontinued: true, replacedBy: ['fit3300'] };
    for (const reviews of [[{}], []]) {
      expect(await show({ ...gone, reviews })).toEqual([
        'No longer in the handbook.',
        'FIT3300 took its place',
      ]);
    }

    expect(await show({ tookOver, reviews: [] })).toEqual([]);
    expect(page.querySelector('.overall-rating, .detailed-ratings')).toBeNull();
  });

  it('asks for stars, but not staff or whoever reviewed the unit', async () => {
    const asks = async (_id: string, email: string) => {
      user$.next({ _id, email });
      await settle();
      return !!fixture.nativeElement.querySelector('app-quick-rating');
    };
    const unit = {
      ...fixture.componentInstance.unit,
      reviews: [{ author: { _id: 'u1' } }, { author: null }],
    };
    fixture.componentRef.setInput('unit', unit);

    expect(await asks('u1', 'abcd0001@student.monash.edu')).toBeFalse();
    expect(await asks('u2', 'abcd0002@student.monash.edu')).toBeTrue();
    expect(await asks('u3', 'first.last@monash.edu')).toBeFalse();
    user$.next(null);
    await settle();
    expect(
      fixture.nativeElement.querySelector('app-quick-rating')
    ).not.toBeNull();
  });

  it('keeps the order when the selected option is picked again', async () => {
    await openSortList();
    await pick('Recent');
    await openSortList();
    await pick('Recent');
    expect(sorts).toEqual(['recent']);

    await openSortList();
    expect(selected()).toEqual(['Recent']);
  });
});
