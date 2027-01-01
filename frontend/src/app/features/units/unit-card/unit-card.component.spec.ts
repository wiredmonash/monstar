import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { IUnit } from '../unit.schema';
import { UnitCardComponent } from './unit-card.component';

const unit = (changes = {}) =>
  ({
    unitCode: 'fit2004',
    name: 'Algorithms and data structures',
    avgOverallRating: 3.4,
    reviews: ['', ''],
    tags: [],
    offerings: [{ location: 'Clayton', period: 'First semester' }],
    ...changes,
  }) as unknown as IUnit;

describe('UnitCardComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  const draw = (...units: IUnit[]) =>
    units.map((data) => {
      const card = TestBed.createComponent(UnitCardComponent);
      card.componentInstance.unit = data;
      card.detectChanges();
      return card.nativeElement as HTMLElement;
    });
  const chips = (card: HTMLElement, row: number) =>
    Array.from(card.querySelectorAll('.chips-row')[row].children).map((chip) =>
      chip.textContent!.trim()
    );

  it('is a link to the unit, so keyboards and new tabs work', () => {
    const [card] = draw(unit());

    expect(card.querySelector('a')!.getAttribute('href')).toBe('/unit/fit2004');
  });

  it('shows the rating in halves, and as text to screen readers', () => {
    const [card] = draw(unit());

    expect(card.querySelectorAll('.bi-star-fill').length).toBe(3);
    expect(card.querySelectorAll('.bi-star-half').length).toBe(1);
    expect(card.querySelectorAll('.bi-star').length).toBe(1);
    expect(card.querySelector('.stars')!.getAttribute('aria-label')).toBe(
      '3.4 / 5'
    );
  });

  it('counts the reviews on The Better Handbook too', () => {
    const [card] = draw(unit({ betterHandbookRatings: [5, 5] }));

    expect(card.querySelector('.stars')!.getAttribute('aria-label')).toBe(
      '4.2 / 5'
    );
    expect(card.textContent).toContain('4 reviews');
  });

  it('ties a ribbon around a new unit until someone reviews it', () => {
    const newIn = new Date().getFullYear();
    const [fresh, reviewed, winter] = draw(
      unit({ newIn, reviews: [], avgOverallRating: 0 }),
      unit({ newIn }),
      unit({
        newIn,
        reviews: [],
        offerings: [{ location: 'Prato', period: 'Winter semester' }],
      })
    );
    const text = (card: HTMLElement) =>
      card.querySelector('.reviews')!.textContent!.trim();

    expect(fresh.querySelector('.new')).not.toBeNull();
    expect(fresh.querySelector('.stars')).toBeNull();
    expect(text(fresh)).toBe(`New in semester 1, ${newIn}`);
    expect(text(winter)).toBe(`New in ${newIn}`);

    expect(reviewed.querySelector('.new')).toBeNull();
    expect(text(reviewed)).toBe('2 reviews');
  });

  it('cuts only the rows that do not fit, before the card is seen', () => {
    const places = [
      'Clayton',
      'Monash Medical School - Alfred Hospital',
      'Monash Suzhou Research Institute',
    ];
    const [short, long] = draw(
      unit(),
      unit({
        offerings: places.map((location) => ({
          location,
          period: 'First semester',
        })),
      })
    );

    expect(chips(short, 0)).toEqual(['Clayton']);
    expect(chips(long, 0)).toEqual(['Clayton', '+2']);
    expect(chips(long, 1)).toEqual(['Sem 1']);
  });

  it('shows a new review without being drawn again', async () => {
    const card = TestBed.createComponent(UnitCardComponent);
    card.componentRef.setInput('unit', unit());
    card.detectChanges();
    card.componentRef.setInput('unit', unit({ reviews: ['', '', ''] }));
    card.detectChanges();

    expect(card.nativeElement.textContent).toContain('3 reviews');
  });
});
