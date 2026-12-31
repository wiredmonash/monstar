import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { WriteReviewUnitComponent } from '@features/reviews/write-review-unit/write-review-unit.component';
import { UserService } from '@features/users/user.service';
import { of } from 'rxjs';
import { GetUnitService } from '../../get-unit.service';
import { IUnitDeeplyPopulated } from '../../unit.schema';
import { UnitReviewHeaderComponent } from './unit-review-header.component';

describe('UnitReviewHeaderComponent sort list', () => {
  let fixture: ComponentFixture<UnitReviewHeaderComponent>;
  let sorts: string[];

  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const openSortList = async () => {
    const button = [...fixture.nativeElement.querySelectorAll('p-button')].find(
      (b) => b.textContent.trim() === 'Sort'
    );
    button.click();
    await settle();
  };

  const options = () =>
    Array.from(document.querySelectorAll<HTMLElement>('.p-listbox-item'));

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
    TestBed.overrideComponent(UnitReviewHeaderComponent, {
      remove: { imports: [WriteReviewUnitComponent] },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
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

  it('moves the focus to the list, and back after Escape', async () => {
    await openSortList();
    expect(document.activeElement?.getAttribute('role')).toBe('listbox');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await settle();
    expect(options()).toEqual([]);
    expect(document.activeElement?.textContent?.trim()).toBe('Sort');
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
