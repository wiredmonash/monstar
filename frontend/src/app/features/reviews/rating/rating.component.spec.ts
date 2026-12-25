import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RatingComponent } from './rating.component';

describe('RatingComponent', () => {
  let fixture: ComponentFixture<RatingComponent>;
  let ratings: number[];

  const query = <T extends HTMLElement>(selector: string) =>
    fixture.nativeElement.querySelector(selector) as T;
  const stars = () =>
    Array.from(query('.stars').children, (star) =>
      star.className.replace(/^bi bi-star-?/, '')
    ).join(' ');

  /** Fraction of the row of stars, from the left. */
  const at = (fraction: number) => {
    const { left, width } = query('.stars').getBoundingClientRect();
    return { clientX: left + width * fraction, bubbles: true };
  };
  const click = (fraction: number) => {
    query('.stars').dispatchEvent(new MouseEvent('click', at(fraction)));
    fixture.detectChanges();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(RatingComponent);
    fixture.componentRef.setInput('inputId', 'enjoyment');
    ratings = [];
    fixture.componentInstance.ratingChange.subscribe((r) => ratings.push(r));
    fixture.detectChanges();
  });

  it('rates in half stars, and the same click again clears it', () => {
    click(0.65);
    expect(stars()).toBe('fill fill fill half ');
    click(0.99);
    click(0.99);
    expect(ratings).toEqual([3.5, 5, 0]);
    expect(stars()).toBe('    ');
  });

  it('shows the rating under the mouse, but not under a finger', () => {
    const move = (pointerType: string) => {
      query('.stars').dispatchEvent(
        new PointerEvent('pointermove', { ...at(0.35), pointerType })
      );
      fixture.detectChanges();
    };
    move('touch');
    expect(stars()).toBe('    ');
    move('mouse');
    expect(stars()).toBe('fill fill   ');
    expect(ratings).toEqual([]);
  });

  it('takes keys through a range input that says the rating', () => {
    const range = query<HTMLInputElement>('input');
    expect(range.getAttribute('aria-valuetext')).toBe('Not rated');
    range.value = '4.5';
    range.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(ratings).toEqual([4.5]);
    expect(range.getAttribute('aria-valuetext')).toBe('4.5 out of 5');
  });

  it('clears with a button, which leaves the focus on the rating', () => {
    click(0.5);
    query('button').click();
    fixture.detectChanges();

    expect(ratings).toEqual([2.5, 0]);
    expect(query('button')).toBeNull();
    expect(document.activeElement).toBe(query('input'));
  });
});
