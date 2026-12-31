import { TestBed } from '@angular/core/testing';
import { IUnitDeeplyPopulated } from '@features/units/unit.schema';
import { GradeBarsComponent } from './grade-bars.component';

describe('GradeBarsComponent', () => {
  const show = (counts: IUnitDeeplyPopulated['gradeCounts']) => {
    const fixture = TestBed.createComponent(GradeBarsComponent);
    fixture.componentRef.setInput('counts', counts);
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    return {
      page,
      columns: Array.from(page.querySelectorAll('li')),
      heights: Array.from(page.querySelectorAll<HTMLElement>('.bar'), (bar) =>
        Math.round(bar.getBoundingClientRect().height)
      ),
    };
  };

  it('shows nothing for a unit without enough grades', () => {
    expect(show(undefined).page.textContent?.trim()).toBe('');
  });

  it('writes the grade and the number at every bar, from HD to N', () => {
    const { page, columns } = show({ N: 1, HD: 4, D: 8, C: 2, P: 0 });

    expect(
      columns.map((li) => li.innerText.replace(/\s+/g, ' ').trim())
    ).toEqual(['4 HD', '8 D', '2 C', '0 P', '1 N']);
    expect(page.textContent).toContain('15 reviews');
  });

  it('makes the bars as tall as the numbers, and none for zero', () => {
    const { heights } = show({ HD: 4, D: 8, C: 2, P: 0, N: 1 });
    const [hd, d, c, p, n] = heights;

    expect(d).toBeGreaterThan(40);
    expect(Math.abs(hd * 2 - d)).toBeLessThan(3);
    expect(Math.abs(c * 4 - d)).toBeLessThan(4);
    expect(p).toBe(0);
    expect(n).toBeGreaterThan(0);
  });
});
