import { TestBed } from '@angular/core/testing';
import { RatingCirclesComponent } from './rating-circles.component';

describe('RatingCirclesComponent', () => {
  const FULL = 'circle full-circle';
  const HALF = 'circle half-circle';
  const EMPTY = 'circle empty-circle';

  const draw = (rating: number): HTMLElement => {
    const fixture = TestBed.createComponent(RatingCirclesComponent);
    fixture.componentRef.setInput('rating', rating);
    fixture.detectChanges();
    return fixture.nativeElement;
  };
  const circles = (rating: number) =>
    Array.from(draw(rating).children, (circle) => circle.className);

  it('fills whole points, half fills any fraction and leaves the rest empty', () => {
    expect(circles(0)).toEqual([EMPTY, EMPTY, EMPTY, EMPTY, EMPTY]);
    expect(circles(3.2)).toEqual([FULL, FULL, FULL, HALF, EMPTY]);
    expect(circles(3.9)).toEqual([FULL, FULL, FULL, HALF, EMPTY]);
    expect(circles(5)).toEqual([FULL, FULL, FULL, FULL, FULL]);
  });

  it('says the rating to a screen reader', () => {
    expect(draw(3.5).getAttribute('role')).toBe('img');
    expect(draw(3.5).getAttribute('aria-label')).toBe('3.5 out of 5');
  });
});
