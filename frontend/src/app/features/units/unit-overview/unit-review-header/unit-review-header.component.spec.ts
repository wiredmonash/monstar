import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { UserService } from '@features/users/user.service';
import { of } from 'rxjs';
import { GetUnitService } from '../../get-unit.service';
import { IUnitDeeplyPopulated } from '../../unit.schema';
import { UnitReviewHeaderComponent } from './unit-review-header.component';

const YEAR = new Date().getFullYear();

describe('UnitReviewHeaderComponent', () => {
  let fixture: ComponentFixture<UnitReviewHeaderComponent>;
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
    TestBed.configureTestingModule({
      imports: [UnitReviewHeaderComponent, NoopAnimationsModule],
      providers: [
        provideRouter([]),
        { provide: UserService, useValue: { currentUser$: of(null) } },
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
