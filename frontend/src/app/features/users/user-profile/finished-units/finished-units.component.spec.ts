import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AutoSaveService } from '@features/auto-save/auto-save.service';
import { EMPTY_RECORD } from '@features/grades/engine/grade-record';
import {
  GradeRecord,
  RecordUnit,
} from '@features/grades/engine/grade-record.types';
import { IReviewFullyPopulated } from '@features/reviews/review.schema';
import { FinishedUnitsComponent } from './finished-units.component';

describe('FinishedUnitsComponent', () => {
  const data = signal<GradeRecord | null>(null);

  const save = (...units: Partial<RecordUnit>[]) =>
    data.set({
      ...EMPTY_RECORD,
      units: units.map((unit) => ({
        id: crypto.randomUUID(),
        code: 'FIT1045',
        name: 'A unit',
        level: 1,
        creditPoints: 6,
        tasks: [],
        mark: 70,
        outcome: null,
        guess: null,
        ...unit,
      })),
    });
  const review = (unitCode: string, overallRating: number) =>
    ({ unit: { unitCode }, overallRating }) as IReviewFullyPopulated;

  function render(...reviews: IReviewFullyPopulated[]) {
    const fixture = TestBed.createComponent(FinishedUnitsComponent);
    const page: HTMLElement = fixture.nativeElement;
    const show = (now: IReviewFullyPopulated[]) => {
      fixture.componentRef.setInput('reviews', now);
      fixture.detectChanges();
    };
    show(reviews);
    return {
      page,
      show,
      text: () => page.textContent!.replace(/\s+/g, ' ').trim(),
      cards: () =>
        Array.from(page.querySelectorAll('li')).map((card) => [
          card.querySelector('b')!.textContent,
          card.querySelector('a')?.getAttribute('href'),
        ]),
    };
  }

  beforeEach(() => {
    data.set(null);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AutoSaveService, useValue: { open: () => ({ data }) } },
      ],
    });
  });

  it('links to a review of each unit that has none, by level', () => {
    save({ code: 'FIT2004' }, { code: 'MAT1830' }, { code: 'FIT1045' });
    const { cards, text } = render(review('fit1045', 3.4));
    expect(cards()).toEqual([
      ['FIT1045', undefined],
      ['MAT1830', '/unit/mat1830/review'],
      ['FIT2004', '/unit/fit2004/review'],
    ]);
    expect(text()).toContain('1 of 3 reviewed. Pick an empty one to start.');
  });

  it('offers a unit again once its review is deleted', () => {
    save({ code: 'FIT1045' });
    const { cards, show } = render(review('fit1045', 3.4));
    show([]);
    expect(cards()).toEqual([['FIT1045', '/unit/fit1045/review']]);
  });

  it('fills the stars like the review card', () => {
    save({ code: 'FIT1045' }, { code: 'FIT1047' });
    const { page } = render(review('fit1045', 3.4));
    const stars = Array.from(page.querySelectorAll('.stars')).map((row) =>
      Array.from(row.children).map((star) =>
        star.className.replace('bi bi-star', '')
      )
    );
    expect(stars).toEqual([
      ['-fill', '-fill', '-fill', '-half', ''],
      ['', '', '', '', ''],
    ]);
  });

  it('has one card per unit the student took to the end', () => {
    save(
      { code: 'FIT1045', mark: 40 },
      { code: 'FIT1045', mark: 65 },
      { code: 'FIT2004', mark: null, outcome: 'NH' },
      { code: 'FIT3045', mark: null, outcome: 'PGO' },
      { code: 'FIT2100', mark: null },
      { code: 'FIT2102', mark: null, guess: 80 },
      { code: 'FIT1008', mark: null, outcome: 'CREDIT' },
      { code: 'FIT1058', mark: null, outcome: 'WDN' },
      { code: 'FIT1059', mark: null, outcome: 'WN' },
      { code: 'ABC1234', name: '' }
    );
    expect(
      render()
        .cards()
        .map(([code]) => code)
    ).toEqual(['FIT1045', 'FIT2004', 'FIT3045']);
  });

  it('asks for no more once every unit has a review, even with no stars', () => {
    save({ code: 'FIT1045' });
    const { cards, text } = render(review('fit1045', 0));
    expect(cards()).toEqual([['FIT1045', undefined]]);
    expect(text()).toContain('1 of 1 reviewed.');
    expect(text()).not.toContain('Pick');
  });

  it('stays away with no finished units', () => {
    save({ mark: null });
    expect(render().text()).toBe('');
  });
});
