import { DeferBlockState, TestBed } from '@angular/core/testing';
import { StarSignsComponent } from './star-signs.component';

describe('StarSignsComponent', () => {
  async function draw(...picked: string[]) {
    const page = TestBed.createComponent(StarSignsComponent);
    page.componentRef.setInput('faculties', [
      { value: 'Arts', code: 'Arts', tone: 'pink' },
      { value: 'Engineering', code: 'Eng', tone: 'orange' },
      { value: 'Information Technology', code: 'FIT', tone: 'violet' },
      { value: 'Law', code: 'Law', tone: 'tan' },
    ]);
    page.componentRef.setInput('picked', picked);
    page.detectChanges();
    for (const sign of await page.getDeferBlocks())
      await sign.render(DeferBlockState.Complete);
    const names = (selector: string) =>
      Array.from<HTMLElement>(
        page.nativeElement.querySelectorAll(selector)
      ).map((sign) => sign.innerText.trim());
    return { signs: names('.sign'), lit: names('.picked'), page };
  }

  it('moves the picked faculties to the top in the order of the picks', async () => {
    const { signs, lit } = await draw('Law', 'Arts');

    expect(signs).toEqual(['Law', 'Arts', 'Eng', 'FIT']);
    expect(lit).toEqual(['Law', 'Arts']);
  });

  it('ignores unknown and repeated faculties from a link', async () => {
    const { signs, lit } = await draw('Wizardry', 'Law', 'Law');

    expect(signs).toEqual(['Law', 'Eng', 'Arts', 'FIT']);
    expect(lit).toEqual(['Law']);
  });

  it('puts a big star where each line starts, and a small one at each bend', async () => {
    const { page } = await draw();
    const sign: HTMLElement = page.nativeElement.querySelector('.sign');
    const places = (selector: string) =>
      Array.from(sign.querySelectorAll<HTMLElement>(selector)).map((star) =>
        ['--x', '--y'].map((side) => star.style.getPropertyValue(side)).join()
      );

    expect(sign.querySelectorAll('polyline').length).toBe(2);
    expect(places('.big')).toEqual(['8,22', '94,80']);
    expect(places('i:not(.big)')).toEqual(['44,50', '8,78', '54,80']);
  });
});
