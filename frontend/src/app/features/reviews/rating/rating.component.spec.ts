import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RatingComponent } from './rating.component';

describe('RatingComponent', () => {
  let fixture: ComponentFixture<RatingComponent>;
  let ratings: number[];

  const query = <T extends HTMLElement>(selector: string): T =>
    fixture.nativeElement.querySelector(selector);
  const stars = () =>
    Array.from(query('.stars').children, (star) =>
      star.className.replace(/^bi bi-star-?/, '')
    ).join(' ');
  const said = () => query('p').textContent?.trim();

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
    fixture.componentRef.setInput('label', 'How much did you enjoy it?');
    ratings = [];
    fixture.componentInstance.rating.subscribe((r) => ratings.push(r));
    fixture.detectChanges();
  });

  it('rates in half stars, and the same click again changes nothing', () => {
    expect(said()).toBe('Half stars count too');
    click(0.65);
    expect(stars()).toBe('fill fill fill half ');
    expect(said()).toBe('3.5 out of 5');

    click(0.99);
    click(0.99);
    expect(ratings).toEqual([3.5, 5]);
    expect(stars()).toBe('fill fill fill fill fill');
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
    expect(range.getAttribute('aria-label')).toBe('How much did you enjoy it?');
    expect(range.getAttribute('aria-valuetext')).toBe('Not rated');
    range.value = '4.5';
    range.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(ratings).toEqual([4.5]);
    expect(range.getAttribute('aria-valuetext')).toBe('4.5 out of 5');
  });
});
