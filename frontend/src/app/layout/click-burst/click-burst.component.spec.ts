import { ClickBurstComponent } from './click-burst.component';

describe('ClickBurstComponent', () => {
  const dots = () => document.querySelectorAll('.click-burst-dot');
  const click = (detail: number) =>
    new MouseEvent('click', { detail, clientX: 40, clientY: 60 });

  afterEach(() => dots().forEach((dot) => dot.remove()));

  it('spawns eight dots at the pointer', () => {
    spyOn(window, 'matchMedia').and.returnValue({
      matches: false,
    } as MediaQueryList);
    new ClickBurstComponent().burst(click(1));

    expect(dots().length).toBe(8);
    expect((dots()[0] as HTMLElement).style.left).toBe('40px');
    expect((dots()[0] as HTMLElement).style.top).toBe('60px');
  });

  it('skips keyboard clicks', () => {
    spyOn(window, 'matchMedia').and.returnValue({
      matches: false,
    } as MediaQueryList);
    new ClickBurstComponent().burst(click(0));

    expect(dots().length).toBe(0);
  });

  it('skips visitors who prefer reduced motion', () => {
    spyOn(window, 'matchMedia').and.returnValue({
      matches: true,
    } as MediaQueryList);
    new ClickBurstComponent().burst(click(1));

    expect(dots().length).toBe(0);
  });
});
